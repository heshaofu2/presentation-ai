import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url);
const { resolveLocale, generationLanguage, sampleLocale } =
  await load.import("../src/i18n/locale");

test("only an explicit browser preference takes precedence over the preferred language", () => {
  for (const language of ["zh", "zh-CN", "zh-HK", "ZH-tw,en;q=0.9"])
    assert.equal(resolveLocale(undefined, language), "zh-CN");
  for (const language of ["en", "ja-JP,zh;q=0.9", null, "zh;q=0,en", "zhx"])
    assert.equal(resolveLocale(undefined, language), "en");
  assert.equal(resolveLocale("en", "zh"), "en");
  assert.equal(resolveLocale("zh-CN", "en"), "zh-CN");
  assert.equal(resolveLocale("invalid", "zh"), "zh-CN");
  assert.equal(resolveLocale(undefined, "en;q=0.5,zh;q=0.9"), "zh-CN");
});

test("generation overrides are per creation, examples use the document language", () => {
  assert.equal(generationLanguage("zh-CN", "en-US"), "en-US");
  assert.equal(generationLanguage("zh-CN"), "zh");
  assert.equal(generationLanguage("en"), "en-US");
  assert.equal(generationLanguage("en", "ja"), "ja");
  assert.equal(sampleLocale("en-US", "zh-CN"), "en");
  assert.equal(sampleLocale("zh", "en"), "zh-CN");
  assert.equal(sampleLocale("ja", "zh-CN"), "zh-CN");
  assert.equal(sampleLocale(null, "en"), "en");
});

test("both interface catalogs render the same messages, including plural forms", async () => {
  const { createTranslator } = await import("next-intl");
  const en = await load.import("../src/i18n/messages/en.json", { default: true });
  const zh = await load.import("../src/i18n/messages/zh-CN.json", { default: true });
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const group of Object.keys(en)) {
    assert.deepEqual(Object.keys(en[group]).sort(), Object.keys(zh[group]).sort(), group);
    for (const [locale, messages] of [["en", en[group]], ["zh-CN", zh[group]]]) {
      const t = createTranslator({ locale, messages, onError(error) { throw error; } });
      for (const key of Object.keys(messages)) {
        const args = Object.fromEntries(
          Array.from(messages[key].matchAll(/\{(\w+)(?:,|\})/g), ([, name]) => [name, 2]),
        );
        assert.ok(t(key, args).trim(), group + "." + key);
      }
    }
  }
});

test("inserting a localized template keeps source, IDs, data and user text intact", async () => {
  const { localizeTemplate } = await load.import("../src/i18n/template");
  const source = {
    id: "Title", type: "h2", children: [{ text: "Title" }, { text: "My title" }],
    data: [{ label: "Q1 Revenue", value: 123 }],
  };
  const chinese = localizeTemplate(source, "zh-CN");
  assert.equal(chinese.id, source.id);
  assert.equal(chinese.children[0].text, "标题");
  assert.equal(chinese.children[1].text, "My title");
  assert.deepEqual(chinese.data, [{ label: "第一季度收入", value: 123 }]);
  assert.equal(source.children[0].text, "Title");
  assert.deepEqual(localizeTemplate(source, "en"), source);
});
