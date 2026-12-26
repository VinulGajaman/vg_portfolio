/** Files over a bad connection: a download that breaks off is started again, a few times, before anything is given up. */
const PAUSES = [500, 1500, 4000];

/** Something that may fail for a moment. `final`: asking again would not help. */
export async function again<T>(work: () => Promise<T>, final: (e: unknown) => boolean = () => false): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await work();
    } catch (e) {
      if (i >= PAUSES.length || final(e)) throw e;
      await new Promise((ok) => setTimeout(ok, PAUSES[i]));
    }
  }
}

class Missing extends Error {}

/** The whole file: whoever gets it need not fear that the rest of it does not come. */
export function get(url: string): Promise<Response> {
  return again(
    async () => {
      const r = await fetch(url);
      if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) throw new Missing(`${url}: ${r.status}`);
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return new Response(await r.arrayBuffer(), { headers: { "content-type": r.headers.get("content-type") ?? "" } });
    },
    (e) => e instanceof Missing,
  );
}
