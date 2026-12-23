

const DEEP_LINK_BASE = "cikap://premium/retour";

Deno.serve((req) => {
  const url = new URL(req.url);
  const cible = DEEP_LINK_BASE + url.search;
  return new Response(null, {
    status: 302,
    headers: { Location: cible },
  });
});
