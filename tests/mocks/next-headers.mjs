let store = {
  headers: { get: () => null },
  cookies: { get: () => undefined },
};

export async function headers() {
  return store.headers;
}

export async function cookies() {
  return store.cookies;
}

export function __setMock(next) {
  store = next;
}