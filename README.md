# SharedCount jQuery helper

This historical browser plugin adds `jQuery.sharedCount(url, fn)` for a single URL
lookup. It is in **compatibility-only maintenance mode** for existing integrations.
The original helper dates to 2014. Current production use is unverified.
Confirm customer demand before expanding browser support or building a replacement.

**Set `jQuery.sharedCount.domain` before the first lookup.** The legacy sample
host is a placeholder. Use a trusted endpoint that keeps your API key on the
server.

## Install and use

Copy [sharedcount.js](sharedcount.js) into your site. Load it after a local copy
of jQuery with Ajax, jqXHR and, for older browsers, JSONP support. There is no
build step. The private npm manifest is for development only.

This example assumes a same-origin proxy at `/sharedcount` that parses the query
once, supplies its own API key and returns JSON. Replace that path with your
trusted lookup endpoint. Ignore the browser's empty `apikey` field when
building the upstream request.

```html
<script src="/js/jquery.js"></script>
<script src="/js/sharedcount.js"></script>
<script>
  jQuery.sharedCount.domain = "/sharedcount";
  jQuery.sharedCount.apikey = "";
  jQuery.sharedCount.timeout = 10000;
  jQuery.sharedCount.legacyEncoding = false;
  jQuery.sharedCount.legacyJsonp = false;

  jQuery.sharedCount("https://example.org/story?tag=a+b&lang=fr#intro", function (data) {
    console.log(data);
  }).fail(function (xhr, status) {
    console.warn("Lookup failed", status, xhr.status);
  });
</script>
```

Pass the URL as you have it, including any existing percent escapes. A falsy
`url` uses `location.href`, including its query and fragment. Check that the full
URL is safe to send. **Keep private keys on the server.** Browser configuration,
request URLs and logs can expose keys and page data.

## Configuration and compatibility

Set these properties on `jQuery.sharedCount` after loading the helper and before
calling it. They apply to subsequent calls on the page.

| Property | Default | Effect |
| --- | --- | --- |
| `domain` | `"//sample.sharedcount.com"` | Full lookup endpoint, including any path. The sample follows the page scheme. Use HTTPS or a same-origin proxy. |
| `apikey` | `""` | Sent as a query field, even when empty. Use only a browser-safe value. |
| `timeout` | Positive jQuery Ajax timeout or 30,000 ms | Set a number from 1 to 2,147,483,647 ms to override it. Zero and invalid values fall back to 30 seconds. |
| `legacyEncoding` | `true` | Keeps the original double encoding. Set to `false` for normal single-pass query parsing. |
| `legacyJsonp` | `true` | Keeps the URL-derived global callback. Set to `false` to let jQuery manage JSONP callback names and cleanup. |

With legacy encoding, a server that parses the query once sees `https%3A%2F%2F…`.
Keep this setting for endpoints that expect an encoded value after parsing.
With `legacyEncoding = false`, jQuery encodes the raw field once and the server
receives the original URL. The helper never decodes your input.

The helper requests JSON when XMLHttpRequest supports CORS. An XHR object
without `withCredentials` selects JSONP, which **executes script from the
endpoint**. If the browser lacks a usable XMLHttpRequest constructor, the
call throws synchronously before sending a request. Use a trusted
endpoint only. Legacy callback names can collide across concurrent requests
and leave functions on `window`. Prefer managed names if the endpoint accepts
any valid callback name.

## Results and errors

SharedCount serves only Facebook and Pinterest. Lookup responses contain data
for these two providers. The helper passes through any legacy or unknown
fields from older responses unchanged.

The helper returns the original `jQuery.ajax` result. The success callback
receives the response data unchanged, including any API error object returned
with HTTP 200. Check that payload according to your endpoint's contract.
Use the returned jqXHR's `.fail()` for HTTP or network errors, timeouts
(`timeout`) and malformed JSON (`parsererror`). Older JSONP transports may only
report a timeout for a failed script. There is no automatic retry.

## Development

With Node.js 18, 20 or 22 and npm, run these commands from the checkout.

```sh
npm run check
npm test
```

No dependency install, browser, key or network is required. You can also run
`node --test` directly. The tests replay every response body from the
[shared v1 fixture corpus](test/fixtures/v1/manifest.json) through the
lookup helper and check failures at their recorded HTTP statuses.
See [Architecture](docs/architecture.md) for the wire
format, compatibility changes, test scope and manual release notes.
