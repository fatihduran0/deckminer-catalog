const HEADERS = { 'User-Agent': 'DeckMinerCatalog/1.0 (github.com/fatihduran0)', Accept: 'application/json' };

/** Fetches, waiting and trying again when the server is busy, failing or does not answer. `pause` grows with each try. */
export async function fetchPatiently(url: string, pause = 2_000, attempt = 1): Promise<Response> {
  let reason = '';
  try {
    const response = await fetch(url, { headers: HEADERS });
    if (response.ok) return response;
    reason = String(response.status);
    if (response.status !== 429 && response.status < 500) attempt = 4;
  } catch (error) {
    reason = error instanceof Error && error.cause ? `${error.message} (${String(error.cause)})` : String(error);
  }
  if (attempt >= 4) throw new Error(`${url}: ${reason}`);
  await new Promise((resolve) => setTimeout(resolve, pause * attempt));
  return fetchPatiently(url, pause, attempt + 1);
}

export async function fetchJson(url: string, pause?: number): Promise<unknown> {
  return (await fetchPatiently(url, pause)).json();
}
