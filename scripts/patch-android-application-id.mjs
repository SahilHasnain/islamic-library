import fs from "node:fs";
import path from "node:path";

const buildTarget = process.env.BUILD_TARGET || "debug-apk";
const androidProjectPath = process.env.ANDROID_PROJECT_DIR || "android";
const gradlePath = path.join(androidProjectPath, "app", "build.gradle");

const suffixByTarget = {
  "debug-apk": ".dev",
  preview: ".preview",
};

const suffix = suffixByTarget[buildTarget];
if (!suffix) {
  console.log(`No application ID suffix for build target "${buildTarget}"; skipping.`);
  process.exit(0);
}

const buildType = buildTarget === "debug-apk" ? "debug" : "release";
const declaration = `applicationIdSuffix "${suffix}"`;

let gradle = fs.readFileSync(gradlePath, "utf8");

const existingSuffix = gradle.match(/applicationIdSuffix\s+"[^"]*"/);
if (existingSuffix) {
  gradle = gradle.replace(existingSuffix[0], declaration);
} else {
  const buildTypePattern = new RegExp(`(\\bbuildTypes\\s*\\{[\\s\\S]*?\\b${buildType}\\s*\\{)`);
  if (!buildTypePattern.test(gradle)) {
    throw new Error(`Could not locate the generated ${buildType} build type in ${gradlePath}.`);
  }
  gradle = gradle.replace(buildTypePattern, `$1\n            ${declaration}`);
}

fs.writeFileSync(gradlePath, gradle);
console.log(`Configured ${buildType} build type with application ID suffix ${suffix}.`);
