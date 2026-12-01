export class NextResponse {
  constructor(body, init) {
    this.body = body;
    this.status = init?.status ?? 200;
    this.headers = new Map(Object.entries(init?.headers ?? {}));
  }

  static json(body, init) {
    return new NextResponse(body, init);
  }

  static redirect(url, init) {
    return new NextResponse(null, { ...init, status: init?.status ?? 307, headers: { location: url } });
  }
}

export class NextRequest {}