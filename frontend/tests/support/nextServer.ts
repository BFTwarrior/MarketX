// Unit-test surface used by the inherited route and guest-cookie checks.
// No Next runtime, network service or cookie signing is involved.
export const NextResponse = Response;

export class NextRequest extends Request {
  readonly nextUrl = new URL(this.url);
  readonly cookies = {
    get: (name: string) => {
      const cookie = this.headers.get("cookie") ?? "";
      const pair = cookie.split(";").map(s => s.trim()).find(s => s.startsWith(name + "="));
      return pair ? { name, value: pair.slice(name.length + 1) } : undefined;
    },
  };
}
