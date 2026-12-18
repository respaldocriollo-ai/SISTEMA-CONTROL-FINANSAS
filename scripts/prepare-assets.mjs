import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/vendor", { recursive: true });
copyFileSync("node_modules/qrcode-generator/dist/qrcode.mjs", "public/vendor/qrcode.mjs");
