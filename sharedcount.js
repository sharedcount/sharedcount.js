jQuery.sharedCount = function(url, fn) {
    var settings = jQuery.sharedCount;
    // A blocked XHR constructor must not silently enable script execution.
    var cors = "withCredentials" in new XMLHttpRequest();
    var timeout = settings.timeout;
    if (timeout === undefined && jQuery.ajaxSettings) {
        timeout = jQuery.ajaxSettings.timeout;
    }

    url = String(url || location.href);
    var arg = {
        data: {
            // jQuery serializes both fields. Only legacy URLs need a first pass.
            url: settings.legacyEncoding ? encodeURIComponent(url) : url,
            apikey: settings.apikey
        },
        url: settings.domain,
        cache: true,
        dataType: cors ? "json" : "jsonp",
        timeout: typeof timeout === "number" && timeout >= 1 && timeout <= 2147483647
            ? timeout : 30000
    };

    if (!cors && settings.legacyJsonp) {
        // Keep the historical callback name independent of query encoding.
        var callbackUrl = settings.legacyEncoding ? arg.data.url : encodeURIComponent(url);
        var cb = "sc_" + callbackUrl.replace(/\W/g, "");
        window[cb] = fn;
        arg.jsonpCallback = cb;
    } else {
        arg.success = fn;
    }
    return jQuery.ajax(arg);
};

jQuery.sharedCount.domain = "//sample.sharedcount.com";
jQuery.sharedCount.apikey = "";
jQuery.sharedCount.legacyEncoding = true;
jQuery.sharedCount.legacyJsonp = true;
