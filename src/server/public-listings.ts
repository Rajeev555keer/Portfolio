// Shared by the catalog, demo links, reviews and creator pages. A published
// listing never confers owner approval, KYC status or permission to take money.
export const otpVerified = `EXISTS (
  SELECT 1 FROM seller_otp_access a
  WHERE a.person=s.person AND a.verifiedAt IS NOT NULL AND a.restricted=0
)`;

export const publicSeller = `((s.status='approved' OR (s.status='pending' AND ${otpVerified}))
  AND EXISTS(SELECT 1 FROM users owner WHERE owner.id=s.person AND owner.enabled=1))`;
export const publicProduct = `p.active=1 AND
  (sp.product IS NULL OR (sp.status='approved' AND ${publicSeller}))`;
export const sellerJoins = `LEFT JOIN seller_products sp ON sp.product=p.id
  LEFT JOIN sellers s ON s.person=sp.seller`;
