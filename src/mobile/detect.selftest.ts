import assert from "node:assert/strict";
import { isMobileUserAgent } from "./detect.js";

assert.equal(isMobileUserAgent(null), false);
assert.equal(isMobileUserAgent(undefined), false);
assert.equal(isMobileUserAgent(""), false);
assert.equal(isMobileUserAgent("   "), false);

assert.equal(
  isMobileUserAgent(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  ),
  true,
);
assert.equal(
  isMobileUserAgent(
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36",
  ),
  true,
);
assert.equal(
  isMobileUserAgent(
    "Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1",
  ),
  true,
);

assert.equal(
  isMobileUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  ),
  false,
);
assert.equal(
  isMobileUserAgent(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  ),
  false,
);
assert.equal(
  isMobileUserAgent(
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  ),
  false,
);

console.log("mobile/detect.selftest: ok");
