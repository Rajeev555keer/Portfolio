import { z } from "zod";
import {
  type SellerProfile,
  avatarLimit,
  avatarSide,
  bannerLimit,
  bannerWidth,
  bannerHeight,
  defaultUsername,
  normalizeUsername,
  validUsername,
  socialLink,
} from "../lib/seller-profile.ts";
import { publicSeller } from "./public-listings.ts";
import { StudioError, type DB } from "./studio-db.ts";

// The application text is private until reviewed. A deliberately empty public
// bio must never fall back to a previously submitted application.
export const usernameField = "COALESCE(page.username,'creator_' || lower(substr(s.sellerId,4)))";
export const followerCount = `(SELECT COUNT(*) FROM seller_follows sf
    JOIN users u ON u.id=sf.follower AND u.enabled=1 WHERE sf.seller=s.person)`;
const liveCount = `(SELECT COUNT(*) FROM seller_products sp JOIN products p ON p.id=sp.product
        WHERE sp.seller=s.person AND sp.status='approved' AND p.active=1)`;
export const profileFields = `s.sellerId,s.brand,
  COALESCE(f.bio,CASE WHEN s.status='approved' THEN s.bio ELSE '' END) AS bio,
  COALESCE(f.avatar,'') AS avatar, ${usernameField} AS username,
  COALESCE(page.banner,'') AS banner, COALESCE(page.instagram,'') AS instagram,
  COALESCE(page.youtube,'') AS youtube, ${followerCount} AS followers`;
export const profileJoin = `LEFT JOIN seller_profiles f ON f.person=s.person
  LEFT JOIN seller_pages page ON page.person=s.person`;

export function sellerProfile(db: DB, person: string) {
  const row = db
    .prepare(
      `
    SELECT ${profileFields},s.status,s.note,s.created,s.updated,
      (s.status IN ('pending','approved') AND NOT EXISTS (
        SELECT 1 FROM seller_otp_access a WHERE a.person=s.person AND a.restricted=1
      )) AS canEdit,
      CASE WHEN ${publicSeller} THEN ${liveCount} ELSE 0 END AS productCount
    FROM sellers s ${profileJoin} WHERE s.person=?
  `,
    )
    .get(person) as
    | (Omit<SellerProfile, "canEdit" | "isPublic"> & {
        status: string;
        note: string;
        created: number;
        canEdit: number;
      })
    | undefined;
  return row
    ? {
        ...row,
        canEdit: !!row.canEdit,
        isPublic: row.status === "approved" || Number(row.productCount) > 0,
      }
    : null;
}

// Only accept the small, single-scan baseline JPEG produced by the editor.
// Exclude EXIF, comments, external URLs, extra scans and trailing payloads.
function isThumbnail(value: string, width: number, height: number, limit: number) {
  if (!value) return true;
  if (value.length > limit) return false;
  const data = Buffer.from(value, "base64");
  const end = data.length - 2;
  if (
    end < 32 ||
    data.toString("base64") !== value ||
    data.readUInt16BE(0) !== 0xffd8 ||
    data.readUInt16BE(end) !== 0xffd9
  )
    return false;

  let frame = false,
    quantization = false,
    huffman = false;
  for (let pos = 2; pos + 4 <= end;) {
    const marker = data.readUInt16BE(pos);
    const length = data.readUInt16BE(pos + 2);
    if (length < 2 || pos + 2 + length > end) return false;
    switch (marker) {
      case 0xffe0:
        if (length !== 16 || data.toString("latin1", pos + 4, pos + 9) !== "JFIF\0") return false;
        break;
      case 0xffe2:
        if (length < 16 || data.toString("latin1", pos + 4, pos + 16) !== "ICC_PROFILE\0")
          return false;
        break;
      case 0xffdb:
        quantization = true;
        break;
      case 0xffc4:
        huffman = true;
        break;
      case 0xffc0:
        if (
          frame ||
          length !== 17 ||
          data[pos + 4] !== 8 ||
          data[pos + 9] !== 3 ||
          data.readUInt16BE(pos + 5) !== height ||
          data.readUInt16BE(pos + 7) !== width
        )
          return false;
        frame = true;
        break;
      case 0xffda:
        if (!frame || !quantization || !huffman || length !== 12 || data[pos + 4] !== 3)
          return false;
        pos += 2 + length;
        if (pos >= end) return false;
        for (; pos < end; pos++) {
          if (data[pos] === 0xff && data[++pos] !== 0) return false;
        }
        return true;
      default:
        return false;
    }
    pos += 2 + length;
  }
  return false;
}

const plainText = (value: string) => !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value);
const change = z
  .object({
    action: z.literal("sellerProfile"),
    sellerId: z.string().min(1).max(64),
    updated: z.number().int().nonnegative().safe(),
    brand: z.string().trim().min(3).max(65).refine(plainText),
    bio: z
      .string()
      .trim()
      .max(500)
      .refine((v) => plainText(v.replaceAll("\n", ""))),
    avatar: z
      .string()
      .max(avatarLimit)
      .refine((value) => isThumbnail(value, avatarSide, avatarSide, avatarLimit)),
    banner: z
      .string()
      .max(bannerLimit)
      .refine((value) => isThumbnail(value, bannerWidth, bannerHeight, bannerLimit))
      .optional(),
    username: z.string().max(26).transform(normalizeUsername).optional(),
    instagram: z.string().max(300).optional(),
    youtube: z.string().max(300).optional(),
  })
  .strict();

export function editSellerProfile(db: DB, person: string, input: unknown) {
  const v = change.parse(input);
  const current = sellerProfile(db, person);
  if (!current?.canEdit) throw new StudioError("Seller profile is unavailable.", 403);
  const username = v.username ?? String(current.username);
  const instagram = socialLink("instagram", v.instagram ?? String(current.instagram));
  const youtube = socialLink("youtube", v.youtube ?? String(current.youtube));
  if (!validUsername(username, String(current.sellerId)) || instagram === null || youtube === null)
    throw new StudioError("Check your username and social links.", 400);
  if (db.prepare("SELECT 1 FROM seller_pages WHERE username=? AND person!=?").get(username, person))
    throw new StudioError("Username already taken.", 409);
  // The session alone selects the seller. The ID and revision guard against
  // a stale form being submitted after an account switch or another edit.
  const updated = db
    .prepare("UPDATE sellers SET brand=?,updated=? WHERE person=? AND sellerId=? AND updated=?")
    .run(v.brand, Math.max(Date.now(), v.updated + 1), person, v.sellerId, v.updated);
  if (!updated.changes) throw new StudioError("Profile changed. Refresh before editing.", 409);
  db.prepare(
    `INSERT INTO seller_profiles(person,bio,avatar) VALUES(?,?,?)
    ON CONFLICT(person) DO UPDATE SET bio=excluded.bio,avatar=excluded.avatar`,
  ).run(person, v.bio, v.avatar);
  db.prepare(
    `INSERT INTO seller_pages(person,username,banner,instagram,youtube) VALUES(?,?,?,?,?)
    ON CONFLICT(person) DO UPDATE SET username=excluded.username,banner=excluded.banner,
    instagram=excluded.instagram,youtube=excluded.youtube`,
  ).run(
    person,
    username === defaultUsername(v.sellerId) ? null : username,
    v.banner ?? String(current.banner),
    instagram,
    youtube,
  );
}
