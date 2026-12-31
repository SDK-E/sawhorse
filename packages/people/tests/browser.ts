import type { Mail } from "../src/config.ts";
import type { People } from "../src/index.ts";
import type { Asked } from "../src/people.ts";

/** A browser with its cookies, at the address of the project. */
export class Browser {
  readonly jar = new Map<string, string>();
  readonly lines: string[] = [];
  readonly #people: People;
  readonly url: string;
  constructor(people: People, url = "http://localhost:3000") {
    this.#people = people;
    this.url = url;
  }
  #take(lines: string[]): void {
    for (const line of lines) {
      this.lines.push(line);
      const [pair = ""] = line.split(";");
      const cut = pair.indexOf("=");
      if (/max-age=0/i.test(line)) this.jar.delete(pair.slice(0, cut));
      else this.jar.set(pair.slice(0, cut), pair.slice(cut + 1));
    }
  }
  request(path: string, init: RequestInit = {}): Request {
    const headers = new Headers(init.headers);
    headers.set("cookie", [...this.jar].map(([name, value]) => `${name}=${value}`).join("; "));
    return new Request(new URL(path, this.url), { ...init, headers });
  }
  async get(path: string): Promise<Response> {
    const answer = await this.#people.handler(this.request(`/api/auth/${path}`));
    this.#take(answer.headers.getSetCookie());
    return answer;
  }
  async post<T = Record<string, any>>(
    path: string,
    body: object = {},
  ): Promise<T & { status: number }> {
    const answer = await this.#people.handler(
      this.request(`/api/auth/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: this.url },
        body: JSON.stringify(body),
      }),
    );
    this.#take(answer.headers.getSetCookie());
    return { ...(await answer.json().catch(() => ({}))), status: answer.status };
  }
  /** What the server does with each request of a page. */
  async asks(): Promise<Asked> {
    const asked = await this.#people.whoAsks(this.request("/api/calls"));
    this.#take(asked.cookies);
    return asked;
  }
  async signIn(email: string, sent: Mail[]): Promise<string> {
    await this.post("email-otp/send-verification-otp", { email, type: "sign-in" });
    const otp = /\d{6}/.exec(sent.findLast(({ to }) => to === email)!.text)![0];
    const { user } = await this.post("sign-in/email-otp", { email, otp });
    return user.id;
  }
}
