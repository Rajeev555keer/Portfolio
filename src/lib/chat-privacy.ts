// Catch common accidental pastes before a message can become online history.
export function containsPrivateDetail(value: string) {
  return /[\w.+-]+@[\w.-]+\.\w{2,}|(?:\d[ -]?){10,}|\b(?:sk[-_]|rk_live_|rzp_live_)[a-z0-9_-]{8,}|\b[a-z0-9]{4,8}(?:-[a-z0-9]{4,8}){2,}\b|\b(?:otp|password|licen[cs]e key|activation code|secret|api key)\s*(?:is|=|:)?\s+[a-z\d_-]{6,}\b/i.test(
    value,
  );
}
