/** RN-38: the invisible "are you a robot" check of the public page. */
export abstract class AntiBotVerifier {
  /** What the page needs to show the check; null when the server has no keys (check off). */
  abstract readonly siteKey: string | null;

  /** True when the check is off or the token is valid. Asked on the server only. */
  abstract verify(token: string | null, clientIp: string): Promise<boolean>;
}
