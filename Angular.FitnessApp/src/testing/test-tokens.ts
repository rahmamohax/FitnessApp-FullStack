/** Builds an unsigned JWT-shaped string; the frontend only decodes the payload. */
export function fakeJwt(claims: Record<string, unknown>): string {
  const encode = (value: object): string =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.signature`;
}

export const AUTH_STORAGE_KEY = 'super_fitness_auth';
