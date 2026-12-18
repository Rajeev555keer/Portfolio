export const avatarSide = 160;
export const avatarLimit = 16_000;

export type SellerProfile = {
  sellerId: string;
  brand: string;
  bio: string;
  avatar: string;
  updated: number;
  canEdit: boolean;
  isPublic: boolean;
};
