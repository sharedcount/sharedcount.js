# Architecture and maintenance

## Scope and request flow

The helper is in compatibility-only maintenance mode for existing integrations.
[sharedcount.js](../sharedcount.js) is the entire browser distribution. It
attaches a two-argument function to the existing global jQuery object. The
integrating site supplies the proxy shown in the README. See the [public lookup documentation](https://www.sharedcount.com/api-docs/get-default)
for the upstream request. The original implementation is commit `24fb9f8`
from April 2014. No current first-party embedding or supported
deployment of the sample host has been confirmed.

1. The caller supplies a URL and success callback. A falsy URL selects
   `location.href`. The function reads its configuration properties on each call.
2. It constructs a flat Ajax `data` object containing `url` and `apikey`.
   With jQuery's standard defaults this is a GET to the configured endpoint
   (path `/` on `//sample.sharedcount.com`). The helper sets `cache: true` to
   avoid jQuery's cache-busting query parameter.
3. The presence of `withCredentials` on a new XMLHttpRequest selects JSON.
   Its value can be false. This is a capability check and does not enable
   credentials. A cross-origin server must allow the requesting origin.
   A failed JSON request is never retried as JSONP.
4. An XHR object without that property selects JSONP. jQuery adds the
   `callback` query field. The server must return `callbackName(payload)` using
   the requested name. The script runs with the page's privileges. As in the
   original, a missing or blocked XHR constructor throws synchronously before
   Ajax runs. This avoids switching to script execution when XHR is blocked.
5. Both branches return the result of `jQuery.ajax` directly. The only operation
   is a lookup. The plugin has no bulk submit, poll, request body or job state.

## Encoding on the wire

jQuery processes an object in `arg.data` by default. For these flat string
fields, `jQuery.param` applies `encodeURIComponent` to each name and value,
joins each pair with `=` and separates pairs with `&`. jQuery appends the query
to the GET URL. Depending on jQuery version, spaces may appear as `%20` or
`+`. A form-query parser handles either, while a literal plus is escaped as
`%2B` in single-pass mode.

For input `https://site.example/a?x=1&y=2#part`, the historical plugin first
calls `encodeURIComponent`. jQuery then encodes every percent sign as `%25`.
The following values exclude the other query fields for clarity.

| Stage | Default `legacyEncoding = true` | Opt-in `legacyEncoding = false` |
| --- | --- | --- |
| Ajax `data.url` | `https%3A%2F%2Fsite.example%2Fa%3Fx%3D1%26y%3D2%23part` | `https://site.example/a?x=1&y=2#part` |
| Wire value of `url` | `https%253A%252F%252Fsite.example%252Fa%253Fx%253D1%2526y%253D2%2523part` | `https%3A%2F%2Fsite.example%2Fa%3Fx%3D1%26y%3D2%23part` |
| After one query parse | `https%3A%2F%2Fsite.example%2Fa%3Fx%3D1%26y%3D2%23part` | `https://site.example/a?x=1&y=2#part` |

The double encoding is real. A server expecting a plain URL after one parse
should use the opt-in setting on the client. Existing integrations may depend on
a second decoding step at the server, so changing the default could corrupt
their inputs. For example, a caller's literal `%2F` must remain `%2F` after the
intended query parse. In single-pass mode it travels as `%252F`. Never pre-decode
the caller's input. The same rules apply to JSONP. The API key always goes
straight to jQuery for serialization.

## Callbacks and failure handling

SharedCount serves only Facebook and Pinterest. The helper forwards lookup
data for both providers unchanged, along with any unknown fields or legacy
properties such as `Reddit` from older responses.

In legacy JSONP mode the helper derives `sc_` plus the percent-encoded URL
with non-word characters removed. It sets `window[name] = fn` and
`jsonpCallback = name`. jQuery can temporarily install its own receiver,
restore the previous function and forward the payload to it. The helper
omits `success` here to avoid calling the user twice. This historical name
is independent of the encoding setting. Repeated URLs or distinct URLs
that sanitize to the same name can overwrite callbacks. The global may
retain the function after completion and the name exposes URL information.

With `legacyJsonp = false`, the helper supplies `success: fn` and delegates
callback naming and cleanup to jQuery. JSON always uses `success: fn`.
The helper leaves parsing, status codes, cancellation and failure reporting
to the jqXHR. A successful JSON payload containing an API error is passed
through. HTTP failures, network errors, invalid JSON and timeouts use jQuery's
failure channel. Script transport error details vary across browsers and
jQuery versions.

The Ajax timeout starts when jQuery makes the Ajax call and includes time
waiting for a connection. The helper uses an explicit `sharedCount.timeout`
when set, otherwise the global Ajax timeout. A missing, nonnumeric, sub-millisecond
or out-of-range value selects 30,000 ms. The upper limit is the signed 32-bit
timer maximum. No client retry or additional timer is installed.

## Offline verification

[The tests](../test/sharedcount.test.js) run the browser script in isolated
Node VM contexts with fake XMLHttpRequest constructors and a capturing
jQuery stub. They exercise both branches, simulate a JSONP response, model
flat-field query serialization, parse it once and verify jqXHR identity and
error forwarding. They simulate jQuery failures directly. A real browser's
CORS enforcement, script cleanup, timer scheduling and live service behaviour
remain outside this suite.

The [v1 fixture corpus](../test/fixtures/v1/manifest.json) is shared with the
Python, PHP and Node SDKs. The stub replays every body as HTTP 200 to check
that parsed JSON, including API error objects, reaches the callback unchanged.
Malformed and empty bodies trigger `parsererror`. Cases with non-200 statuses
also run at their recorded status to verify that only `jqXHR.fail` fires.
Fixtures from other endpoints test response handling only. The helper still
makes lookup requests exclusively.

Run `npm run check` and `npm test` from the repository root. The private
[package manifest](../package.json) has no dependencies. [CI](../.github/workflows/ci.yml)
runs syntax checks and `node --test` on Node 18, 20 and 22 on pushes and pull
requests. These versions describe the test harness only.

## Release notes for maintainers

- Requests previously inherited jQuery's potentially unlimited timeout. They
  now have a 30-second fallback. Existing positive global limits still apply
  unless the caller sets the plugin timeout.
- The domain and API key are now public function properties. Migrate any
  custom edits of the old local variables to assignments after script load.
  The sample domain and empty key remain the defaults.
- Single encoding and jQuery-managed JSONP names are independent opt-ins.
  The two-argument signature, default escaping, named JSONP convention,
  current-page fallback and Ajax return value remain intact.

Before a deliberate legacy distribution, verify any custom settings and both
transports against a local stub with the target site's jQuery build. Distribute
the reviewed source and MIT license directly. There is no bundle, registry
release, automated publishing or deployment step.
