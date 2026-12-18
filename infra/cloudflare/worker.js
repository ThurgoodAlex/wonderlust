/* global URL, fetch, Request */
// Serves wonderlustapp.com from CloudFront. The AWS Free plan can't issue the certificate
// CloudFront needs for its own domain, so Cloudflare terminates TLS for wonderlustapp.com and this
// Worker forwards each request to the CloudFront address. fetch() sets the Host header from the
// URL, which is what CloudFront needs; Cloudflare's Origin Rule host override is Enterprise-only.
export default {
  fetch(request) {
    const url = new URL(request.url);
    url.hostname = 'd2thcp7wvh128w.cloudfront.net';
    return fetch(new Request(url, request));
  },
};
