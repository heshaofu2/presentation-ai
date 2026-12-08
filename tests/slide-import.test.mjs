import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { importSlideXml } = await load.import("@/lib/presentation/import-dsl");
const { parseSlideXml } = await load.import(
  "@/components/notebook/presentation/utils/parser",
);
const { serializeSlidesToXml } = await load.import(
  "@/components/notebook/presentation/utils/slide-serializer",
);

function columnDeck(left, right, layout = "COLUMNS") {
  return `<PRESENTATION><SECTION><${layout}><DIV${left}><P>Left</P></DIV><DIV${right}><P>Right</P></DIV></${layout}></SECTION></PRESENTATION>`;
}

test("explicit column percentages survive import and XML export", () => {
  const slides = importSlideXml(columnDeck(' width="56"', ' width="44"'), 1);
  const [group] = slides[0].content;
  assert.deepEqual(group.children.map((col) => col.width), ["56", "44"]);
  const exported = serializeSlidesToXml(slides);
  assert.match(exported, /<DIV width="56">/);
  assert.match(exported, /<DIV width="44">/);
  assert.deepEqual(importSlideXml(exported, 1), slides);
});

test("column widths accept decimal percentages and preserve legacy equal columns", () => {
  const [sized] = importSlideXml(columnDeck(' width="55.36"', ' width="44.64"'));
  assert.deepEqual(sized.content[0].children.map((col) => col.width), ["55.36", "44.64"]);
  const [legacy] = importSlideXml(columnDeck("", ""));
  assert.deepEqual(legacy.content[0].children.map((col) => col.width), ["", ""]);
});

test("column percentages must be complete and respect editor width limits", () => {
  for (const xml of [
    columnDeck(' width="56"', ""),
    columnDeck(' width="56"', ' width="43"'),
    columnDeck(' width="0"', ' width="100"'),
    columnDeck(' width="9"', ' width="91"'),
    columnDeck(' width="101"', ' width="1"'),
    columnDeck(' width="56.123"', ' width="43.877"'),
    columnDeck(' width="56%"', ' width="44%"'),
    columnDeck(' width="56"', ' width="44"', "BOXES"),
  ]) {
    assert.throws(() => importSlideXml(xml), { code: "INVALID_ATTRIBUTE" });
  }
});

test("column imports accept independently rounded exported thirds", () => {
  const xml = '<PRESENTATION><SECTION><COLUMNS>' +
    '<DIV width="33.33"><P>Third</P></DIV>'.repeat(3) +
    '</COLUMNS></SECTION></PRESENTATION>';
  const [slide] = importSlideXml(xml);
  assert.deepEqual(slide.content[0].children.map((col) => col.width),
    ["33.33", "33.33", "33.33"]);
});

test("imported titles and steps use the same editable nodes as streaming generation", () => {
  const xml = `<PRESENTATION>
  <SECTION id="purpose" layout="vertical">
    <H1>把项目例会变成决策会</H1>
    <P>先写清楚需要决定的问题，再邀请能作决定的人。</P>
  </SECTION>
  <SECTION id="follow-up">
    <H1>从阻塞到下一步行动</H1>
    <STEPS variant="arrow">
      <DIV><H2>说明影响</H2><P>指出受影响的交付及依赖。</P></DIV>
      <DIV><H2>约定行动</H2><P>记录负责人和下次检查时间。</P></DIV>
    </STEPS>
  </SECTION>
</PRESENTATION>`;
  const slides = importSlideXml(xml, 2, true);
  assert.deepEqual(slides, parseSlideXml(xml));
  assert.ok(slides.every((slide) => slide.content[0].type === "h1"));
});

test("previously accepted title and heading styles still import", () => {
  const xml =
    '<PRESENTATION><SECTION id="cover"><TITLE>已有的封面</TITLE></SECTION>' +
    '<SECTION id="body"><H2>已有的标题</H2></SECTION></PRESENTATION>';
  assert.deepEqual(importSlideXml(xml, 2), parseSlideXml(xml));
});

test("Skill mode rejects a page starting with H2 and repeated primary titles", () => {
  assert.throws(
    () =>
      importSlideXml(
        "<PRESENTATION><SECTION><H1>首页</H1></SECTION><SECTION><H2>缺少主标题</H2></SECTION></PRESENTATION>",
        2,
        true,
      ),
    { code: "INVALID_PAGE_TITLE", slide: 2 },
  );
  assert.throws(
    () =>
      importSlideXml(
        "<PRESENTATION><SECTION><H1>主标题</H1><H1>重复主标题</H1></SECTION></PRESENTATION>",
        1,
        true,
      ),
    { code: "INVALID_PAGE_TITLE", slide: 1 },
  );
});

test("layout families preserve table cells, column text and timeline data", () => {
  const xml =
    "<PRESENTATION><SECTION><COLUMNS><DIV><H3>计划</H3><P>A &amp; B</P></DIV></COLUMNS></SECTION>" +
    '<SECTION><TIMELINE orientation="horizontal"><DIV><P>验收</P></DIV></TIMELINE></SECTION>' +
    "<SECTION><TABLE><TR><TH>指标</TH></TR><TR><TD>42%</TD></TR></TABLE></SECTION></PRESENTATION>";
  const slides = importSlideXml(xml, 3);
  assert.deepEqual(
    slides.map((s) => s.content[0].type),
    ["column_group", "timeline", "table"],
  );
  for (const text of ["A & B", "验收", "指标", "42%"])
    assert.ok(JSON.stringify(slides).includes(text));
});

const section = (content) =>
  "<PRESENTATION><SECTION>" + content + "</SECTION></PRESENTATION>";

test("two uploaded cover images are distinct editable column nodes", () => {
  const left = "a".repeat(64);
  const right = "b".repeat(64);
  const images = { ownerId: "owner-id", pages: new Map() };
  const [slide] = importSlideXml(
    section(
      `<H1>封面</H1><COLUMNS><DIV><IMG asset="${left}" alt="左图" /></DIV><DIV><IMG asset="${right}" alt="右图" /></DIV></COLUMNS>`,
    ),
    1,
    true,
    images,
  );
  assert.equal(slide.content[0].type, "h1");
  const blocks = slide.content[1].children.map((column) => column.children[0]);
  assert.deepEqual(
    blocks.map(({ type, imageSource, query, url }) => [
      type,
      imageSource,
      query,
      url,
    ]),
    [
      ["img", "upload", "左图", "/api/slides/images/owner-id/" + left],
      ["img", "upload", "右图", "/api/slides/images/owner-id/" + right],
    ],
  );
  assert.deepEqual(
    [...images.pages],
    [
      [left, 1],
      [right, 1],
    ],
  );
});

test("uploaded root images use the existing slide image position", () => {
  const xml = `<PRESENTATION><SECTION layout="right"><H1>封面</H1><IMG asset="${"e".repeat(64)}" alt="右图" /></SECTION></PRESENTATION>`;
  const [slide] = importSlideXml(xml, 1, true, {
    ownerId: "owner-id",
    pages: new Map(),
  });
  assert.equal(slide.rootImage.layoutType, "right");
  assert.equal(slide.rootImage.imageSource, "upload");
});

test("imported images require an uploaded asset reference and a description", () => {
  const images = { ownerId: "owner-id", pages: new Map() };
  assert.throws(
    () =>
      importSlideXml(
        section('<IMG url="https://example.com/image.png" />'),
        1,
        false,
        images,
      ),
    { code: "INVALID_ATTRIBUTE" },
  );
  assert.throws(
    () =>
      importSlideXml(
        section(`<IMG asset="${"d".repeat(64)}" />`),
        1,
        false,
        images,
      ),
    { code: "INVALID_IMAGE" },
  );
  assert.throws(
    () =>
      importSlideXml(
        section(`<IMG asset="${"c".repeat(64)}" alt="配图" /><P>正文</P>`),
        1,
        false,
        images,
      ),
    { code: "INVALID_NESTING" },
  );
});

const items =
  "<DIV><H2>计划</H2><P>负责人</P></DIV><DIV><H2>实施</H2><P>验收人</P></DIV>";
const layouts = [
  ["BULLETS", "bullets"],
  ["ICONS", "icons"],
  ["BOXES", "boxes"],
  ["ARROWS", "arrows"],
  ["ARROW-SEQUENCE", "arrow-vertical"],
  ["STAIRCASE", "staircase"],
  ["CYCLE", "cycle"],
  ["PYRAMID", "pyramid"],
  ["SNAKE", "snake"],
  ["CONNECTED-CIRCLES", "connected-circles"],
  ["COMPARE", "compare"],
  ["BEFORE-AFTER", "before-after"],
];
for (const [tag, type] of layouts) {
  test(tag + " creates the editor's component and keeps item text", () => {
    const xml = section(
      "<H1>行动</H1><" + tag + ">" + items + "</" + tag + ">",
    );
    const slide = importSlideXml(xml, 1)[0];
    assert.equal(slide.content[1].type, type);
    assert.match(JSON.stringify(slide.content[1]), /负责人/);
  });
}

test("specialized layouts preserve their required data", () => {
  const xml = section(
    "<H1>评估</H1><PROS-CONS><PROS><LI>提速</LI></PROS><CONS><LI>需培训</LI></CONS></PROS-CONS>" +
      '<STATS statstype="circle-bold"><DIV stat="42%"><H2>转化率</H2></DIV></STATS>' +
      '<CIRCULAR-GRID centerText="客户">' +
      items +
      "</CIRCULAR-GRID>" +
      '<SLOPE><DIV icon="target"><H4>启动</H4></DIV><DIV><H4>收尾</H4></DIV></SLOPE>' +
      '<LABEL>小标签</LABEL><QUOTE author="甲">原话</QUOTE><BLOCKQUOTE>来源</BLOCKQUOTE>' +
      '<CALLOUT variant="warning">复核</CALLOUT><CODE language="typescript">let a = 1;</CODE>',
  );
  const content = importSlideXml(xml, 1)[0].content;
  assert.deepEqual(
    content.slice(1, 5).map((node) => node.type),
    ["pros-cons", "stats", "circular-grid", "slope"],
  );
  for (const value of [
    "提速",
    "需培训",
    "42%",
    "客户",
    "收尾",
    "小标签",
    "原话",
    "来源",
    "复核",
    "let a = 1;",
  ]) {
    assert.ok(JSON.stringify(content).includes(value));
  }
});

for (const type of ["bar", "line", "area", "pie"]) {
  test(type + " chart contains only the submitted series", () => {
    const xml = section(
      '<H1>趋势</H1><CHART charttype="' +
        type +
        '">\n| label | value |\n| --- | --- |\n| 第一周 | 12.5 |\n| 第二周 | 7 |\n</CHART>',
    );
    const chart = importSlideXml(xml, 1)[0].content[1];
    assert.equal(chart.type, "chart-" + type);
    assert.deepEqual(chart.data, [
      { label: "第一周", value: 12.5 },
      { label: "第二周", value: 7 },
    ]);
  });
}

for (const [code, xml] of [
  ["INVALID_XML", section("<H2>missing closing tag")],
  ["UNSUPPORTED_TAG", section("<CARD>kept?</CARD>")],
  ["INVALID_NESTING", section("<STEPS><P>misplaced</P></STEPS>")],
  ["EMPTY_ELEMENT", section("<P> </P>")],
  ["INVALID_ATTRIBUTE", section('<P layout="left">Hi</P>')],
  [
    "INVALID_TABLE",
    section("<TABLE><TR><TH>A</TH></TR><TR><TD>A</TD><TD>B</TD></TR></TABLE>"),
  ],
  [
    "INVALID_CHART",
    section(
      '<CHART charttype="line">| label | value |\n| --- | --- |\n| 第一周 | 缺数据 |</CHART>',
    ),
  ],
  ["INVALID_NESTING", section("<COMPARE><DIV><P>少了一列</P></DIV></COMPARE>")],
  [
    "INVALID_NESTING",
    section("<SLOPE><DIV><P>组件会丢弃额外说明</P></DIV></SLOPE>"),
  ],
  ["INVALID_ATTRIBUTE", section("<STATS><DIV><H2>缺数据</H2></DIV></STATS>")],
  ["PAGE_COUNT", section("<H1>Only one</H1>")],
  [
    "DUPLICATE_SLIDE_ID",
    '<PRESENTATION><SECTION id="a"><P>A</P></SECTION><SECTION id="a"><P>B</P></SECTION></PRESENTATION>',
  ],
]) {
  test(code, () => assert.throws(() => importSlideXml(xml, 2), { code }));
}
