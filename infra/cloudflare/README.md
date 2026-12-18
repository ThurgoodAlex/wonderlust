# Cloudflare in front of CloudFront

`wonderlustapp.com` is registered at Namecheap, whose nameservers point at Cloudflare (free plan).

- **DNS:** a proxied CNAME `@` to the prod CloudFront domain (the `AppUrl` stack output).
- **Worker `wonderlust-proxy`:** `worker.js`, routed from `wonderlustapp.com/*`. Free plan: 100,000
  requests a day.
- **Sign-in:** the repo variable `EXTRA_ORIGINS_PROD` is `https://wonderlustapp.com`, so Cognito
  accepts it as a callback and logout URL.

If the prod stack is ever recreated, its CloudFront domain changes: update the hostname in
`worker.js` and the DNS record. Moving to the AWS paid plan lets CloudFront serve the domain with an
ACM certificate instead (`customDomain` and `certificateArn` in `infra/lib/settings.ts`), and this
Worker can be deleted.
