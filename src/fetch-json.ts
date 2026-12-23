const HEADERS = { 'User-Agent': 'DeckMinerCatalog/1.0 (github.com/fatihduran0)', Accept: 'application/json' };

/** Fetches, waiting and trying again when the server is busy, failing or does not answer. */
export async function fetchPatiently(url: string, attempt = 1): Promise<Response> {
  let reason = '';
  try {
    const response = await fetch(url, { headers: HEADERS });
    if (response.ok) return response;
    reason = String(response.status);
    if (response.status !== 429 && response.status < 500) attempt = 4;
  } catch (error) {
    reason = String(error);
  }
  if (attempt >= 4) throw new Error(`${url}: ${reason}`);
  await new Promise((resolve) => setTimeout(resolve, 2_000 * attempt));
  return fetchPatiently(url, attempt + 1);
}

export async function fetchJson(url: string): Promise<unknown> {
  return (await fetchPatiently(url)).json();
}
