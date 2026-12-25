const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { STATUS_CODES } = require("node:http");
const { join } = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const manifest = require("./fixtures/v1/manifest.json");
const source = readFileSync(require.resolve("../sharedcount.js"), "utf8");
const page = "https://site.example/a?x=1&y=2#part";
const callbackName = "sc_https3A2F2Fsiteexample2Fa3Fx3D126y3D223part";

function CorsXHR() { this.withCredentials = false; }
function LegacyXHR() {}

// Capture the jQuery boundary. Each load has its own browser globals and settings.
function load(XMLHttpRequest = CorsXHR) {
    const requests = [];
    const jQuery = {
        ajaxSettings: {},
        ajax(options) {
            const failures = [];
            const xhr = {
                fail(handler) {
                    failures.push(handler);
                    return xhr;
                }
            };
            requests.push({
                options, xhr,
                respond(body, status = 200) {
                    xhr.status = status;
                    xhr.responseText = body;
                    if (status >= 400) {
                        return this.reject(status, "error", STATUS_CODES[status]);
                    }
                    let data = body;
                    if (options.dataType === "json") {
                        try {
                            data = JSON.parse(body);
                        } catch (error) {
                            return this.reject(200, "parsererror", error);
                        }
                    }
                    options.success(data, "success", xhr);
                },
                reject(status, reason, error) {
                    xhr.status = status;
                    failures.forEach(handler => handler(xhr, reason, error));
                }
            });
            return xhr;
        }
    };
    const browser = { jQuery, XMLHttpRequest, location: { href: page } };
    browser.window = browser;
    vm.runInNewContext(source, browser, { filename: "sharedcount.js" });
    return { sharedCount: jQuery.sharedCount, jQuery, browser, requests };
}

// Model jQuery's GET defaults and jQuery.param for flat string fields.
// URL.searchParams then performs the server's single form-query parse.
function lookup(options) {
    assert.equal(options.method || options.type || "GET", "GET");
    assert.notEqual(options.processData, false);
    const fields = Object.entries(options.data).map(([name, value]) =>
        encodeURIComponent(name) + "=" + encodeURIComponent(value)
    );
    if (options.dataType === "jsonp") {
        fields.push("callback=" + encodeURIComponent(options.jsonpCallback || "jQuery_generated"));
    }
    return new URL(options.url + "?" + fields.join("&"), page);
}

test("CORS uses JSON, the sample root, legacy encoding and the original jqXHR", () => {
    const { sharedCount, requests, browser } = load();
    assert.equal(sharedCount.length, 2);
    const fn = () => {};
    const xhr = sharedCount(page, fn);
    assert.equal(requests.length, 1);
    const { options } = requests[0];
    assert.equal(xhr, requests[0].xhr);
    assert.equal(options.success, fn);
    assert.equal(options.url, "//sample.sharedcount.com");
    assert.equal(options.cache, true);
    assert.equal(options.dataType, "json");
    assert.equal(options.timeout, 30000);
    assert.equal(options.jsonpCallback, undefined);
    assert.equal(browser[callbackName], undefined);
    const request = lookup(options);
    assert.equal(request.pathname, "/");
    assert.equal(request.search,
        "?url=https%253A%252F%252Fsite.example%252Fa%253Fx%253D1%2526y%253D2%2523part&apikey=");
    assert.equal(request.searchParams.get("url"), "https%3A%2F%2Fsite.example%2Fa%3Fx%3D1%26y%3D2%23part");
});

test("legacy JSONP installs the original named callback and returns the jqXHR", () => {
    const { sharedCount, browser, requests } = load(LegacyXHR);
    const received = [];
    const fn = body => received.push(body);
    const xhr = sharedCount(page, fn);
    const { options } = requests[0];
    assert.equal(xhr, requests[0].xhr);
    assert.equal(options.dataType, "jsonp");
    assert.equal(options.cache, true);
    assert.equal(options.timeout, 30000);
    assert.equal(options.success, undefined);
    assert.equal(options.jsonpCallback, callbackName);
    assert.equal(browser[callbackName], fn);
    const request = lookup(options);
    assert.equal(request.pathname, "/");
    assert.deepEqual(Object.fromEntries(request.searchParams), {
        url: encodeURIComponent(page), apikey: "", callback: callbackName
    });
    vm.runInContext(callbackName + '({"count":7})', browser);
    assert.equal(received.length, 1);
    assert.equal(received[0].count, 7);
});

for (const [transport, XHR] of [["JSON", CorsXHR], ["JSONP", LegacyXHR]]) {
    test(transport + " supports single encoding and a custom lookup endpoint", () => {
        const { sharedCount, requests } = load(XHR);
        sharedCount.domain = "https://lookup.example/v1/count";
        sharedCount.apikey = "test &+%=?";
        sharedCount.legacyEncoding = false;
        sharedCount.timeout = 1250;
        for (const input of [
            page,
            "https://例子.example/café/📚?q=雪 + sun&key=a=b#fiancé",
            "https://site.example/%2F%20?q=%23%26%2B%25&next=a?b=c#x+y",
            "https://site.example/?x=1&apikey=outside&callback=other#%zz"
        ]) {
            sharedCount(input, () => {});
            const { options } = requests.at(-1);
            assert.equal(options.timeout, 1250);
            assert.equal(options.data.url, input);
            const request = lookup(options);
            assert.equal(request.origin, "https://lookup.example");
            assert.equal(request.pathname, "/v1/count");
            assert.equal(request.hash, "");
            assert.deepEqual(request.searchParams.getAll("url"), [input]);
            assert.deepEqual(request.searchParams.getAll("apikey"), [sharedCount.apikey]);
            const callbacks = transport === "JSONP"
                ? ["sc_" + encodeURIComponent(input).replace(/\W/g, "")] : [];
            assert.deepEqual(request.searchParams.getAll("callback"), callbacks);
        }
    });

    test(transport + " uses location.href for falsy URLs in either mode", () => {
        const { sharedCount, requests } = load(XHR);
        for (const legacy of [true, false]) {
            sharedCount.legacyEncoding = legacy;
            for (const input of [undefined, null, ""]) {
                sharedCount(input, () => {});
                const { options } = requests.at(-1);
                assert.equal(options.data.url, legacy ? encodeURIComponent(page) : page);
            }
        }
    });
}

test("managed JSONP delegates callback naming to jQuery", () => {
    const { sharedCount, browser, requests } = load(LegacyXHR);
    sharedCount.legacyJsonp = false;
    const fn = () => {};
    sharedCount(page, fn);
    const { options } = requests[0];
    assert.equal(options.dataType, "jsonp");
    assert.equal(options.jsonpCallback, undefined);
    assert.equal(browser[callbackName], undefined);
    assert.equal(options.success, fn);
    assert.equal(options.data.url, encodeURIComponent(page));
});

test("an unavailable or blocked XHR constructor does not trigger a script request", () => {
    for (const XHR of [null, function BlockedXHR() { throw new Error("blocked"); }]) {
        const { sharedCount, browser, requests } = load(XHR);
        assert.throws(() => sharedCount(page, () => {}), /constructor|blocked/);
        assert.equal(requests.length, 0);
        assert.equal(browser[callbackName], undefined);
    }
});

test("timeout respects a global limit, allows overrides and falls back to 30 seconds", () => {
    const { sharedCount, jQuery, requests } = load();
    jQuery.ajaxSettings.timeout = 4500;
    for (const [setting, expected] of [[undefined, 4500], [900, 900], [0, 30000],
        [-1, 30000], [0.5, 30000], [Infinity, 30000], [2147483648, 30000], ["bad", 30000]]) {
        sharedCount.timeout = setting;
        sharedCount(page, () => {});
        assert.equal(requests.at(-1).options.timeout, expected);
    }
});

// The helper only makes lookups. Other endpoints supply response bodies only.
for (const fixture of manifest.cases) {
    const body = readFileSync(join(__dirname, "fixtures/v1", fixture.file), "utf8");
    const input = fixture.request?.query?.url || page;

    test("HTTP 200 fixture: " + fixture.id, () => {
        const { sharedCount, requests } = load();
        const received = [];
        const xhr = sharedCount(input, data => received.push(data));
        let failure;
        xhr.fail((response, reason, error) => { failure = { response, reason, error }; });

        // Replay each body as HTTP 200 to isolate JSON handling from HTTP failures.
        requests[0].respond(body);
        if (fixture.id === "malformed_json" || fixture.id === "empty_body") {
            assert.deepEqual(received, []);
            assert.equal(failure.response, xhr);
            assert.equal(failure.reason, "parsererror");
            assert.ok(failure.error instanceof SyntaxError);
            return;
        }

        assert.equal(failure, undefined);
        assert.deepEqual(received, [JSON.parse(body)]);
        const [payload] = received;
        if (fixture.id === "domain_whitelist") {
            assert.ok(Array.isArray(payload.domains));
            assert.equal(typeof payload.whitelist_domains_enabled, "boolean");
        } else if (fixture.id === "usage") {
            const values = Object.values(payload).map(day => day.allow_overages);
            assert.ok(values.includes(0));
            assert.ok(values.includes(null));
            assert.ok(values.every(value => [0, 1, null].includes(value)));
        } else if (fixture.id === "bulk_submit_invalid_urls") {
            assert.ok(payload.error["Failed urls"].endsWith(", "));
        }
    });

    if (fixture.status !== 200) {
        test("HTTP " + fixture.status + " fixture: " + fixture.id, () => {
            const { sharedCount, requests } = load();
            const xhr = sharedCount(input, assert.fail);
            const failures = [];
            xhr.fail((...args) => failures.push(args));

            requests[0].respond(body, fixture.status);
            assert.equal(failures.length, 1);
            const [response, reason, error] = failures[0];
            assert.equal(response, xhr);
            assert.equal(response.status, fixture.status);
            assert.equal(response.responseText, body);
            assert.equal(reason, "error");
            assert.equal(error, STATUS_CODES[fixture.status]);
            if (fixture.id === "error_expired_bulk_id") {
                assert.equal(response.status, 410);
            }
        });
    }
}

test("usage also passes through allow_overages enabled as integer 1", () => {
    const { sharedCount, requests } = load();
    const payload = { "2026-12-26": { allow_overages: 1 } };
    const received = [];
    sharedCount(page, data => received.push(data)).fail(assert.fail);
    requests[0].respond(JSON.stringify(payload));
    assert.deepEqual(received, [payload]);
});

test("an API error in a successful JSON response reaches the callback unchanged", () => {
    const { sharedCount, requests } = load();
    const payload = { error: "Quota exceeded" };
    let received;
    sharedCount(page, data => { received = data; });
    requests[0].respond(JSON.stringify(payload));
    assert.deepEqual(received, payload);
});

test("invalid JSON reaches jqXHR.fail as a parser error", () => {
    const { sharedCount, requests } = load();
    const xhr = sharedCount(page, assert.fail);
    let failure;
    xhr.fail((response, reason, error) => { failure = { response, reason, error }; });
    requests[0].respond('{"count":');
    assert.equal(failure.response, xhr);
    assert.equal(failure.reason, "parsererror");
    assert.ok(failure.error instanceof SyntaxError);
});

test("HTTP, transport and timeout failures pass through jqXHR.fail", () => {
    for (const [status, reason, error] of [
        [403, "error", "Forbidden"],
        [0, "error", "offline"],
        [0, "timeout", "timeout"]
    ]) {
        const { sharedCount, requests } = load();
        const xhr = sharedCount(page, assert.fail);
        let failure;
        xhr.fail((...args) => { failure = args; });
        requests[0].reject(status, reason, error);
        assert.equal(failure[0], xhr);
        assert.equal(failure[0].status, status);
        assert.equal(failure[1], reason);
        assert.equal(failure[2], error);
    }
});
