// Logs one line per page view on threde.ai, then serves the static page.
// Read the log in the Cloudflare dashboard: Workers & Pages > threde-site >
// Logs, filtered to messages containing "visit".

const BOT_UA = /bot|crawl|spider|slurp|scan|preview|fetch|monitor|uptime|probe|curl|wget|python|httpx|aiohttp|go-http|java\/|okhttp|node-fetch|axios|headless|phantom|puppeteer|playwright|lighthouse|semrush|ahrefs|dataprovider|awario|xpanse|leakix|censys|zgrab|masscan|nmap|jetpack|facebookexternalhit|whatsapp|slack|discord|telegram|twitter|linkedin/i;

const HOSTING_ORG = /amazon|aws|google|microsoft|azure|digitalocean|hetzner|ovh|linode|akamai|vultr|oracle|alibaba|tencent|ucloud|choopa|leaseweb|contabo|scaleway|m247|datacamp|datacenter|data center|hosting|cloud|server|colo|vps|semrush/i;

async function reverseDns(ip) {
  try {
    let name;
    if (ip.includes(":")) {
      const full = expandIpv6(ip);
      name = full.replace(/:/g, "").split("").reverse().join(".") + ".ip6.arpa";
    } else {
      name = ip.split(".").reverse().join(".") + ".in-addr.arpa";
    }
    const res = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${name}&type=PTR`,
      { headers: { accept: "application/dns-json" } }
    );
    const data = await res.json();
    const ans = (data.Answer || []).find((a) => a.type === 12);
    return ans ? ans.data.replace(/\.$/, "") : null;
  } catch {
    return null;
  }
}

function expandIpv6(ip) {
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const fill = Array(8 - h.length - t.length).fill("0");
  return [...h, ...fill, ...t].map((p) => p.padStart(4, "0")).join(":");
}

// Last two labels of a hostname, e.g. "pool-1-2-3-4.nycmny.fios.verizon.net" -> "verizon.net".
function baseDomain(host) {
  if (!host) return null;
  const parts = host.split(".");
  const twoPartTld = /^(co|com|net|org|ac|gov|edu)\.[a-z]{2}$/i.test(parts.slice(-2).join("."));
  return parts.slice(twoPartTld ? -3 : -2).join(".");
}

async function logVisit(request, response) {
  const cf = request.cf || {};
  const ua = request.headers.get("user-agent") || "";
  const ip = request.headers.get("cf-connecting-ip") || "";
  const org = cf.asOrganization || "";
  const url = new URL(request.url);

  const reasons = [];
  if (!ua) reasons.push("no user agent");
  else if (BOT_UA.test(ua)) reasons.push("bot user agent");
  if (HOSTING_ORG.test(org)) reasons.push("hosting network");
  if (!request.headers.get("accept-language")) reasons.push("no accept-language");

  const host = await reverseDns(ip);
  console.log(JSON.stringify({
    event: "visit",
    likely_human: reasons.length === 0,
    bot_reasons: reasons,
    path: url.pathname,
    status: response.status,
    ip,
    network: org,
    asn: cf.asn,
    domain: baseDomain(host),
    hostname: host,
    country: cf.country,
    region: cf.region,
    city: cf.city,
    referrer: request.headers.get("referer") || null,
    user_agent: ua,
  }));
}

export default {
  async fetch(request, env, ctx) {
    const response = await env.ASSETS.fetch(request);
    const type = response.headers.get("content-type") || "";
    if (request.method === "GET" && type.includes("text/html")) {
      ctx.waitUntil(logVisit(request, response));
    }
    return response;
  },
};
