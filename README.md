# SharedCount jQuery helper

**Legacy client.** GitHub lists this repository as unarchived. The default branch ends at `24fb9f8` (April 2014), and no current production embedding or release workflow was verified. The code runs in the caller's browser and has no SharedCount server role.

[sharedcount.js](sharedcount.js) adds `jQuery.sharedCount(url, callback)`. It builds a request for the configured domain with `url` and `apikey` query fields, choosing JSON or JSONP according to browser capabilities. The domain and key are source variables in the helper. The configured sample endpoint's current support is unverified. The current counting API runs in [sharedcount-hetzner](https://github.com/sharedcount/sharedcount-hetzner).

There is no package manifest, separate build or automated test suite. Run `node --check sharedcount.js` for syntax. To review behavior, use a local browser page with jQuery and a stub API. A real private API key in this helper would be visible to the browser and network logs. Distribute the source directly only for a deliberate legacy client release; no current bundle or registry pipeline is documented.
