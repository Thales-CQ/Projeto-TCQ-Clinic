import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_VISUAL_THEME, isVisualTheme, VISUAL_THEMES } from "../src/styles/themeRegistry.js";
import { applyVisualTheme, readStoredVisualTheme, SKIN_STORAGE_KEY, storeVisualTheme } from "../src/styles/visualThemePreference.js";
import { canAccessDestination, navigationForUser, resolveDestination } from "../src/routes/navigation.js";

function themeValue(skin, setSkin = () => {}, setTheme = () => {}) {
  return {
    skin,
    setSkin,
    visualThemes: VISUAL_THEMES,
    theme: "light",
    setTheme,
    toggleTheme() {},
    themeValues: { LIGHT: "light", DARK: "dark" },
    themeUpdating: false,
  };
}

async function loadModules(paths) {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    cacheDir: "/tmp/clinica-vite-tests",
  });
  try {
    return await Promise.all(paths.map((path) => vite.ssrLoadModule(path)));
  } finally {
    await vite.close();
  }
}

test("the registry is the single source of truth for selectable templates", async () => {
  const css = await readFile(new URL("../src/styles/themes.css", import.meta.url), "utf8");
  assert.equal(new Set(VISUAL_THEMES.map((theme) => theme.id)).size, VISUAL_THEMES.length);
  assert.equal(isVisualTheme(DEFAULT_VISUAL_THEME), true);
  assert.equal(isVisualTheme("template-que-nao-existe"), false);

  for (const theme of VISUAL_THEMES) {
    const selector = theme.id === DEFAULT_VISUAL_THEME
      ? ":root {"
      : `:root[data-skin="${theme.id}"] {`;
    assert.ok(css.includes(selector), `missing token block for ${theme.id}`);
    for (const key of ["light", "lightAccent", "dark", "darkAccent"]) {
      assert.match(theme.swatch[key], /^#[0-9a-f]{6}$/i, `${theme.id}.${key}`);
    }
  }
});

test("the alternative skin redefines every semantic token in both modes", async () => {
  const css = await readFile(new URL("../src/styles/themes.css", import.meta.url), "utf8");
  assert.match(css, /:root\[data-skin="tray"\] \{/);
  assert.match(css, /:root\[data-skin="tray"\]\[data-theme="dark"\] \{/);

  const blockFor = (selector) => {
    const start = css.indexOf(selector);
    assert.notEqual(start, -1, `missing selector: ${selector}`);
    return css.slice(start, css.indexOf("\n}", start));
  };
  const tokensIn = (block) => new Set(
    [...block.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]),
  );

  const original = tokensIn(blockFor(":root {"));
  const trayLight = tokensIn(blockFor(':root[data-skin="tray"] {'));
  const trayDark = tokensIn(blockFor(':root[data-skin="tray"][data-theme="dark"] {'));

  assert.ok(original.size > 20);
  for (const token of original) {
    assert.ok(trayLight.has(token), `tray light is missing ${token}`);
    assert.ok(trayDark.has(token), `tray dark is missing ${token}`);
  }
});

test("the tray skin is an additive structural layer, never a classic override", async () => {
  const css = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");
  assert.match(css, /:root\[data-skin="tray"\]/);
  assert.match(css, /@keyframes tray-content-enter/);
  assert.doesNotMatch(css, /:root\s*\{/);

  const main = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");
  assert.match(main, /import\s+['"]\.\/styles\/skin-tray\.css['"]/);
});

test("action buttons share one semantic palette and never borrow the menu color", async () => {
  const [themes, tray] = await Promise.all([
    readFile(new URL("../src/styles/themes.css", import.meta.url), "utf8"),
    readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8"),
  ]);

  const blockFor = (selector) => {
    const start = themes.indexOf(selector);
    assert.notEqual(start, -1, `missing token block: ${selector}`);
    return themes.slice(start, themes.indexOf("\n}", start));
  };
  const tokensIn = (block) => new Map(
    [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, key, value]) => [key, value.trim()]),
  );

  const classic = tokensIn(blockFor(":root {"));
  const classicDark = tokensIn(blockFor(':root[data-theme="dark"] {'));
  const light = tokensIn(blockFor(':root[data-skin="tray"] {'));
  const dark = tokensIn(blockFor(':root[data-skin="tray"][data-theme="dark"] {'));

  const roles = [
    "--color-action-confirm", "--color-action-confirm-hover", "--color-on-action-confirm",
    "--color-action-edit", "--color-action-edit-hover", "--color-on-action-edit",
    "--color-action-danger-hover", "--color-on-action-danger",
    "--color-action-neutral", "--color-action-neutral-hover", "--color-on-action-neutral",
  ];
  for (const [name, palette] of Object.entries({ classic, classicDark, light, dark })) {
    for (const role of roles) assert.ok(palette.get(role), `${name} is missing ${role}`);
  }

  // Clássico keeps its blue actions; Bandeja maps save to the confirm green.
  assert.notEqual(classic.get("--color-action-primary"), classic.get("--color-action-confirm"));
  assert.notEqual(classicDark.get("--color-action-primary"), classicDark.get("--color-action-confirm"));
  for (const palette of [light, dark]) {
    assert.equal(palette.get("--color-action-primary"), palette.get("--color-action-confirm"));
    assert.notEqual(palette.get("--color-action-primary"), palette.get("--color-primary"));
    assert.notEqual(palette.get("--color-action-edit"), palette.get("--color-primary"));
    assert.notEqual(palette.get("--color-action-edit"), palette.get("--color-action-status-inactive"));
    assert.notEqual(palette.get("--color-danger"), palette.get("--color-action-confirm"));
  }

  const luminance = (hex) => {
    const channels = hex.replace("#", "").match(/../g)
      .map((value) => parseInt(value, 16) / 255)
      .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const contrast = (foreground, background) => {
    const [brighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
    return (brighter + 0.05) / (darker + 0.05);
  };
  for (const [action, foreground, background] of [
    ["confirmar", "--color-on-action-confirm", "--color-action-confirm"],
    ["editar", "--color-on-action-edit", "--color-action-edit"],
    ["editar (hover)", "--color-on-action-edit", "--color-action-edit-hover"],
    ["cancelar", "--color-on-action-danger", "--color-danger"],
    ["neutro", "--color-on-action-neutral", "--color-action-neutral"],
  ]) {
    for (const [mode, palette] of [["claro", light], ["escuro", dark]]) {
      const ratio = contrast(palette.get(foreground), palette.get(background));
      assert.ok(ratio >= 4.5, `${action}/${mode}: contraste ${ratio.toFixed(2)}`);
    }
  }

  // O verde e o vermelho permanecem nos valores fixados pelo template; só o
  // âmbar de editar foi suavizado para ficar vivo sem pesar no tema claro.
  assert.equal(light.get("--color-action-confirm"), "#0f7f63");
  assert.equal(light.get("--color-danger"), "#b3263b");
  assert.equal(light.get("--color-action-edit"), "#f6cc72");
  assert.equal(light.get("--color-action-edit-hover"), "#e6b03f");
  // No escuro o hover precisa ser percebido: azul-aço mais presente.
  assert.equal(dark.get("--color-nav-hover"), "#263a63");
  assert.equal(dark.get("--color-action-neutral-hover"), "#38507a");

  for (const selector of [
    ".login__form > .button",
    ".auth-layout__panel > .button",
    ".integration-settings__credential-actions .button",
    ".patient-list__edit.button", ".user-list__edit.button", ".profile-list__edit.button",
    ".patient-create__cancel.button", ".user-form__cancel.button",
    ".profile-form__cancel.button", ".password-form__cancel.button",
    ".patient-edit__status-button--inactive.button",
    ".user-edit__status-button--inactive.button",
    ".profile-form__status-button--inactive.button",
  ]) {
    assert.ok(tray.includes(`:root[data-skin="tray"] ${selector}`), `tray is missing ${selector}`);
  }

  const actionSection = tray.slice(tray.indexOf("/* Action palette."), tray.indexOf("/* Tables:"));
  assert.doesNotMatch(actionSection, /background:[^;]*var\(--color-primary\)/);
  assert.doesNotMatch(actionSection, /border-color:[^;]*var\(--color-nav-accent\)/);
  assert.doesNotMatch(actionSection, /box-shadow:[^;]*color-mix/);
  // O fio branco interno (--tray-shine) não aparece mais em nenhum botão.
  assert.doesNotMatch(actionSection, /--tray-shine/);
  assert.match(actionSection, /:root\[data-skin="tray"\] \.button \{[^}]*box-shadow: var\(--tray-control-shadow\);/s);
});

test("tray controls carry depth, not a colored illumination halo", async () => {
  const trayCss = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");

  assert.doesNotMatch(trayCss, /\.menu__link[^}]*box-shadow:[^;]*color-mix/);
  assert.doesNotMatch(trayCss, /\.button[^}]*box-shadow:[^;]*color-mix/);
  assert.match(trayCss, /\.menu__link--open:not\(\.menu__link--active\) \{[^}]*box-shadow: var\(--tray-control-shadow\);/s);
});

test("dark tray hover shifts to a clearly visible steel blue", async () => {
  const trayCss = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");

  const hoverSection = trayCss.slice(
    trayCss.indexOf("/* No escuro o hover"),
    trayCss.indexOf("/* Panels:"),
  );
  assert.match(hoverSection, /\.menu__link:hover:not\(\.menu__link--active\):not\(\.menu__link--open\)/);
  assert.match(hoverSection, /\.menu__submenu-panel \.menu__link:hover:not\(\[aria-current="page"\]\)/);
  assert.match(hoverSection, /background: #2b4470;/);
  assert.match(hoverSection, /\.menu__icon \{[^}]*background: #38507a;/s);
  // A mudança é de cor, não um brilho acrescentado.
  assert.doesNotMatch(hoverSection, /box-shadow/);
});

test("each submenu option has its own restrained icon highlight", async () => {
  const trayCss = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");

  assert.match(trayCss, /\.menu__submenu-panel \.menu__icon \{[^}]*background: var\(--tray-glass-soft\);[^}]*border: 1px solid var\(--tray-steel\);/s);
  assert.match(trayCss, /\.menu__submenu-panel \.menu__link:hover:not\(\[aria-current="page"\]\) \.menu__icon \{/);
  assert.match(trayCss, /\.menu__submenu-panel \.menu__link\[aria-current="page"\] \.menu__icon \{[^}]*background: rgb\(255 255 255 \/ 18%\);/s);
});

test("appearance picker renders every registered template with live previews", async () => {
  const [{ default: ThemePicker }, { ThemeContext }] = await loadModules([
    "/src/components/ThemePicker/ThemePicker.jsx",
    "/src/contexts/ThemeContext.js",
  ]);
  const render = (skin) => renderToStaticMarkup(createElement(ThemeContext.Provider, {
    value: themeValue(skin),
  }, createElement(ThemePicker)));

  const classic = render("classic");
  assert.equal(classic.match(/type="radio"/g).length, VISUAL_THEMES.length);
  assert.match(classic, /<legend[^>]*>Template visual<\/legend>/);
  for (const option of VISUAL_THEMES) {
    assert.match(classic, new RegExp(`value="${option.id}"`));
    assert.match(classic, new RegExp(option.label));
    assert.match(classic, new RegExp(`--preview-light:\\s*${option.swatch.light}`));
    assert.match(classic, new RegExp(`--preview-dark:\\s*${option.swatch.dark}`));
  }
  assert.match(classic, /checked=""[^>]*value="classic"/);
  assert.doesNotMatch(classic, /checked=""[^>]*value="tray"/);
  assert.match(classic, /Em uso/);
  assert.match(classic, /A escolha fica neste navegador/);

  const tray = render("tray");
  assert.match(tray, /checked=""[^>]*value="tray"/);
  assert.doesNotMatch(tray, /checked=""[^>]*value="classic"/);
  assert.match(tray, /theme-picker__option--selected/);
});

test("appearance page controls the template and the light/dark mode", async () => {
  const [{ default: Appearance }, { ThemeContext }] = await loadModules([
    "/src/pages/Appearance/Appearance.jsx",
    "/src/contexts/ThemeContext.js",
  ]);
  const html = renderToStaticMarkup(createElement(ThemeContext.Provider, {
    value: themeValue("classic"),
  }, createElement(Appearance)));

  assert.match(html, /<h1[^>]*>Aparência<\/h1>/);
  assert.match(html, /Template visual/);
  assert.match(html, /Bandeja de vidro/);
  assert.match(html, /Modo de cor/);
  assert.match(html, /aria-pressed="true"[^>]*>\s*<span[^>]*><\/span>\s*Claro/);
  assert.match(html, /aria-pressed="false"[^>]*>\s*<span[^>]*><\/span>\s*Escuro/);
  assert.match(html, /data-mode="light"/);
  assert.match(html, /data-mode="dark"/);
  assert.match(html, /Template atual: <strong>Clássico<\/strong>/);
});

test("theme controls reveal the destination theme color on hover and mark selection with a green LED", async () => {
  const [{ default: ThemeToggle }, { ThemeContext }] = await loadModules([
    "/src/components/ThemeToggle/ThemeToggle.jsx",
    "/src/contexts/ThemeContext.js",
  ]);

  // No modo claro o próximo tema é o escuro; o atributo guia a cor do hover.
  const lightHtml = renderToStaticMarkup(createElement(ThemeContext.Provider, {
    value: themeValue("classic"),
  }, createElement(ThemeToggle)));
  assert.match(lightHtml, /data-next-theme="dark"/);
  assert.match(lightHtml, /aria-label="Tema escuro"/);

  const darkHtml = renderToStaticMarkup(createElement(ThemeContext.Provider, {
    value: { ...themeValue("classic"), theme: "dark" },
  }, createElement(ThemeToggle)));
  assert.match(darkHtml, /data-next-theme="light"/);
  assert.match(darkHtml, /aria-label="Tema escuro"/);

  const toggleCss = await readFile(new URL("../src/components/ThemeToggle/ThemeToggle.css", import.meta.url), "utf8");
  // Fundo branco + sol amarelo / fundo preto + lua branca, sem borda.
  assert.match(toggleCss, /\.theme-toggle \{[^}]*border: 0;/s);
  assert.doesNotMatch(toggleCss, /border-color:/);
  assert.match(toggleCss, /\.theme-toggle\[data-next-theme="light"\]:is\([^}]*\{[^}]*color: var\(--color-theme-sun\);\s*background: var\(--color-theme-sun-surface\);/s);
  assert.match(toggleCss, /\.theme-toggle\[data-next-theme="dark"\]:is\([^}]*\{[^}]*color: var\(--color-theme-moon\);\s*background: var\(--color-theme-moon-surface\);/s);
  // No toque o mesmo padrão fica permanente e o ícone é o do destino.
  assert.match(toggleCss, /@media \(hover: none\)/);
  assert.match(toggleCss, /\.theme-toggle__icon--current \{[^}]*display: none;/s);
  assert.match(toggleCss, /\.theme-toggle__icon--hover \{[^}]*display: grid;/s);

  const appearanceCss = await readFile(new URL("../src/pages/Appearance/Appearance.css", import.meta.url), "utf8");
  assert.match(appearanceCss, /\.appearance__mode-option\[data-mode="light"\]:hover[^{]*\{[^}]*var\(--color-theme-light-swatch\)/s);
  assert.match(appearanceCss, /\.appearance__mode-option\[data-mode="dark"\]:hover[^{]*\{[^}]*var\(--color-theme-dark-swatch\)/s);
  // O LED verde aparece só na opção pressionada.
  assert.match(appearanceCss, /\.appearance__mode-option\[aria-pressed="true"\] \.appearance__mode-dot \{[^}]*var\(--appearance-led\)/s);

  const themesCss = await readFile(new URL("../src/styles/themes.css", import.meta.url), "utf8");
  for (const key of [
    "--color-theme-light-swatch", "--color-theme-dark-swatch",
    "--color-theme-sun", "--color-theme-sun-surface",
    "--color-theme-moon", "--color-theme-moon-surface",
  ]) {
    assert.match(themesCss, new RegExp(`${key}:`));
  }
  // Todas as aparências usam exatamente o mesmo valor para o botão de tema.
  assert.equal((themesCss.match(/--color-theme-sun: #f2c14e;/g) ?? []).length, 3);
  assert.equal((themesCss.match(/--color-theme-sun-surface: #ffffff;/g) ?? []).length, 3);
  assert.equal((themesCss.match(/--color-theme-moon: #ffffff;/g) ?? []).length, 3);
  assert.equal((themesCss.match(/--color-theme-moon-surface: #050505;/g) ?? []).length, 3);

  const trayCss = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");
  assert.doesNotMatch(trayCss, /\.theme-toggle \{[^}]*box-shadow/s);
  assert.doesNotMatch(trayCss, /\.theme-toggle:hover/s);
});

test("account menu stays focused on account actions", async () => {
  const [{ default: HeaderAccountMenu }] = await loadModules([
    "/src/components/HeaderAccountMenu/HeaderAccountMenu.jsx",
  ]);
  const html = renderToStaticMarkup(createElement(HeaderAccountMenu, { onLogout() {} }));

  assert.match(html, /href="#\/minha-conta"/);
  assert.match(html, /href="#\/alterar-senha"/);
  assert.match(html, /aria-label="Minha conta"/);
  assert.doesNotMatch(html, /Template visual|Bandeja de vidro/);
});

test("appearance is a permission-free destination inside Configurações", () => {
  const destination = resolveDestination("#/configuracoes/aparencia");
  assert.equal(destination.id, "aparencia");
  assert.equal(destination.moduleId, "configuracoes");
  assert.equal(canAccessDestination(destination, {}), true);
  assert.equal(canAccessDestination(destination, null), true);

  const settings = navigationForUser({}).find((item) => item.id === "configuracoes");
  const appearance = settings.children.find((item) => item.id === "aparencia");
  assert.equal(appearance.label, "Aparência");
  assert.equal(appearance.icon, "appearance");
  assert.equal(appearance.href, "#/configuracoes/aparencia");
});

test("template persistence validates against the registry instead of a hardcoded whitelist", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /visualThemeBootstrap\.js/);
  assert.doesNotMatch(html, /storedSkin\s*===\s*"tray"/);

  const bootstrap = await readFile(new URL("../src/styles/visualThemeBootstrap.js", import.meta.url), "utf8");
  assert.match(bootstrap, /readStoredVisualTheme/);
  assert.match(bootstrap, /applyVisualTheme/);

  const provider = await readFile(new URL("../src/contexts/ThemeProvider.jsx", import.meta.url), "utf8");
  assert.match(provider, /readStoredVisualTheme/);
  assert.doesNotMatch(provider, /SKIN_STORAGE_KEY/);
  assert.match(provider, /applyVisualTheme\(skin\)/);

  const writes = [];
  const storage = {
    value: "tray",
    getItem() { return this.value; },
    setItem(key, value) { writes.push([key, value]); this.value = value; },
  };
  assert.equal(readStoredVisualTheme(storage), "tray");
  storage.value = "template-que-nao-existe";
  assert.equal(readStoredVisualTheme(storage), null);
  storeVisualTheme("classic", storage);
  assert.deepEqual(writes, [[SKIN_STORAGE_KEY, "classic"]]);

  const documentTarget = { documentElement: { dataset: {} } };
  applyVisualTheme("tray", documentTarget);
  assert.equal(documentTarget.documentElement.dataset.skin, "tray");
  applyVisualTheme("template-que-nao-existe", documentTarget);
  assert.equal(documentTarget.documentElement.dataset.skin, DEFAULT_VISUAL_THEME);
});

test("current page and open submenu are visually separate states in both skins", async () => {
  const [menuCss, trayCss, menuSource] = await Promise.all([
    readFile(new URL("../src/components/Menu/Menu.css", import.meta.url), "utf8"),
    readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8"),
    readFile(new URL("../src/components/Menu/Menu.jsx", import.meta.url), "utf8"),
  ]);

  assert.match(menuSource, /menu__link--open/);
  assert.match(menuCss, /\.menu__link--open:not\(\.menu__link--active\)/);
  assert.match(trayCss, /\.menu__link--open:not\(\.menu__link--active\)/);
  assert.doesNotMatch(trayCss, /aria-expanded="true"[^{]*\{[^}]*background:\s*var\(--color-primary\)/);
  assert.match(trayCss, /\.menu__submenu-panel \.menu__link\[aria-current="page"\]/);

  const [{ default: Menu }] = await loadModules(["/src/components/Menu/Menu.jsx"]);
  const html = renderToStaticMarkup(createElement(Menu, {
    items: navigationForUser({}),
    currentDestination: resolveDestination("#/configuracoes/aparencia"),
  }));
  assert.match(html, /class="menu__link menu__link--active"/);
  assert.doesNotMatch(html, /menu__link--open/);
});

test("only one menu key carries the dark blue at a time", async () => {
  const [{ default: Menu }] = await loadModules(["/src/components/Menu/Menu.jsx"]);
  const permissions = [
    "patients.view", "patients.create", "users.view", "users.create",
    "users.assign_profiles", "profiles.view", "profiles.create",
  ];
  const render = (hash) => renderToStaticMarkup(createElement(Menu, {
    items: navigationForUser({ permissions }),
    currentDestination: resolveDestination(hash),
  }));

  const home = render("#/inicio");
  assert.match(home, /aria-label="Início"[^>]*aria-current="page"/);

  const patients = render("#/pacientes/consultar");
  assert.match(patients, /class="menu__link menu__link--active"/);
  assert.doesNotMatch(patients, /aria-label="Início"[^>]*aria-current="page"/);
  assert.match(patients, /aria-label="Consultar pacientes"[^>]*href="#\/pacientes\/consultar"[^>]*aria-current="page"/);
  assert.doesNotMatch(patients, /aria-label="Cadastrar paciente"[^>]*href="#\/pacientes\/cadastrar"[^>]*aria-current="page"/);
});

test("tray navigation keeps the desktop column and leaves mobile to the dedicated drawer", async () => {
  const [menuCss, trayCss, menuSource] = await Promise.all([
    readFile(new URL("../src/components/Menu/Menu.css", import.meta.url), "utf8"),
    readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8"),
    readFile(new URL("../src/components/Menu/Menu.jsx", import.meta.url), "utf8"),
  ]);

  // Nenhuma aparência mantém a barra inferior inalcançável: no mobile da
  // Bandeja quem navega é o drawer dedicado.
  assert.doesNotMatch(menuCss, /menu__mobile-bar/);
  assert.doesNotMatch(trayCss, /menu__mobile-bar/);
  assert.doesNotMatch(menuSource, /menu__mobile-bar|MOBILE_SHORTCUT_IDS/);
  assert.match(menuCss, /justify-content: center;/);

  const desktopColumn = trayCss.slice(
    trayCss.indexOf("/* No desktop o submenu"),
    trayCss.indexOf("/* Panels:"),
  );
  assert.match(desktopColumn, /\.menu__submenu \{\s*display: none;/);
  // A coluna mantém sua posição original; quem responde à largura é o
  // conteúdo, que cede espaço na medida em que a coluna alcança a área central.
  assert.match(trayCss, /--tray-submenu-top:\s*22vh/);
  assert.match(trayCss, /--tray-submenu-width:\s*18rem/);
  assert.match(trayCss, /--tray-content-gutter:\s*max\(0px, calc\(\(100vw - var\(--content-max-width\)\) \/ 2\)\)/);
  assert.match(desktopColumn, /\.menu__submenu-panel \{[^}]*position: absolute;[^}]*top: max\(calc\(100% \+ var\(--space-2\)\), var\(--tray-submenu-top\)\);[^}]*left: 0;/s);
  assert.match(desktopColumn, /\.menu__submenu-panel \{[^}]*max-height: calc\([^}]*overflow-y: auto;/s);
  assert.match(trayCss, /\.main-layout:has\(\.menu__submenu-panel:not\(\[hidden\]\)\)[^}]*padding-left: max\(/s);
  assert.match(desktopColumn, /\.menu__submenu-panel \{[^}]*border-radius: var\(--radius-control\);/s);
  assert.doesNotMatch(desktopColumn, /\.menu__submenu-panel \{[^}]*border-top: 0;/s);
  assert.match(desktopColumn, /\[data-source="more"\][\s\S]*?\[data-source="shortcut"\][\s\S]*?display: none;/);
  assert.match(desktopColumn, /\.menu__sheet-nav:first-child \{\s*display: none;/);

  const mobile = trayCss.slice(trayCss.indexOf("@media (max-width: 760px)"));
  assert.match(mobile, /\.menu__list,\s*:root\[data-skin="tray"\] \.menu__submenu-panel\[data-source="navigation"\]/);
  assert.match(mobile, /\[data-source="navigation"\][\s\S]*?\[data-source="menu"\][\s\S]*?display: none;/);
  assert.match(mobile, /\.menu__submenu-panel \{[^}]*position: fixed;[^}]*top: 0;\s*right: 0;\s*bottom: 0;\s*left: 0;/s);
  assert.match(mobile, /\.menu__sheet-nav:first-child \{\s*display: grid;/);

  assert.match(menuSource, /aria-label="Voltar ao menu"/);
  assert.match(menuSource, /aria-label="Fechar menu"/);
  assert.match(menuSource, /data-source=\{open\?\.source\}/);
  assert.match(menuSource, /source === "menu" && tray\) return;/);
  const menuState = await readFile(new URL("../src/components/Menu/menuState.js", import.meta.url), "utf8");
  assert.match(menuState, /manualOpen\?\.routeKey === routeKey/);
  // Toda navegação por link encerra a abertura manual, inclusive ao clicar
  // na rota atual (quando não há hashchange para invalidá-la).
  assert.match(menuSource, /function handleNavigate\(item\) \{/);
  assert.match(menuSource, /if \(!target\) \{\s*setManualOpen\(null\);/s);
  assert.equal((menuSource.match(/onClick=\{\(event\) => \{[\s\S]*?handleNavigate\(item\);/g) || []).length, 1);

  const [{ default: Menu }] = await loadModules(["/src/components/Menu/Menu.jsx"]);
  const html = renderToStaticMarkup(createElement(Menu, {
    items: navigationForUser({
      permissions: [
        "patients.view", "patients.create", "users.view", "users.create",
        "users.assign_profiles", "profiles.view", "profiles.create",
      ],
    }),
    currentDestination: resolveDestination("#/inicio"),
  }));
  assert.doesNotMatch(html, /aria-label="Navegação rápida"/);
  assert.doesNotMatch(html, /aria-label="Mais opções"/);
  assert.doesNotMatch(html, /menu__mobile-item/);
  assert.match(html, />Início<\/a>/);
  assert.match(html, />Pacientes<\/button>/);
  assert.doesNotMatch(html, /menu__sheet-nav/);
});

test("tray selects the first permitted submenu and uses Voltar instead of a close button", async () => {
  const [trayCss, menuSource, menuState] = await Promise.all([
    readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8"),
    readFile(new URL("../src/components/Menu/Menu.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/Menu/menuState.js", import.meta.url), "utf8"),
  ]);

  assert.match(menuState, /function resolveModuleAutoDestination/);
  assert.match(menuState, /origin !== "menu"/);
  assert.match(menuSource, /function isDesktop\(\)/);
  assert.match(menuSource, /matchMedia\("\(min-width: 761px\)"\)/);
  assert.match(menuSource, /resolveModuleAutoDestination\(\{/);
  assert.match(menuSource, /guardedSetHash\(child\.href\)/);
  assert.match(menuSource, /onClick=\{\(\) => handleModuleClick\(item, origin\)\}/);
  assert.match(menuSource, /menu__sheet-nav menu__sheet-nav--close/);

  // O X não existe em nenhum breakpoint da Bandeja: Voltar e a troca de aba
  // substituem o fechamento, como no aplicativo do Facebook.
  assert.match(trayCss, /:root\[data-skin="tray"\] \.menu__sheet-nav--close \{\s*display: none;\s*\}/);
  const mobile = trayCss.slice(trayCss.indexOf("@media (max-width: 760px)"));
  assert.match(mobile, /\.menu__sheet-nav \{\s*width: 2\.75rem;\s*height: 2\.75rem;\s*\}/);
  assert.doesNotMatch(mobile, /\.menu__sheet-nav--close \{\s*display: (grid|flex);/);
});

test("tray desktop merges brand, menu and account into one floating rail", async () => {
  const trayCss = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");
  const rail = trayCss.slice(
    trayCss.indexOf("/* Desktop: logo"),
    trayCss.indexOf("@media (max-width: 760px)"),
  );

  assert.match(trayCss, /--tray-rail-height:\s*4\.5rem/);
  assert.match(rail, /:root\[data-skin="tray"\] \.header \{[^}]*position: fixed;[^}]*z-index: 50;/s);
  assert.match(rail, /:root\[data-skin="tray"\] \.header__inner \{[^}]*max-width: none;/s);
  assert.match(rail, /:root\[data-skin="tray"\] \.menu \{[^}]*position: fixed;[^}]*z-index: 51;/s);
  assert.match(rail, /:root\[data-skin="tray"\] \.menu \{[^}]*background: transparent;[^}]*pointer-events: none;/s);
  assert.match(rail, /:root\[data-skin="tray"\] :is\(\.menu__link, \.menu__submenu-panel\) \{\s*pointer-events: auto;/);
  assert.match(rail, /main-layout__content[^}]*padding-top: calc\(var\(--tray-rail-height\)/s);
  assert.match(rail, /header__status[^}]*clip: rect\(0 0 0 0\)/s);

  const mobile = trayCss.slice(trayCss.indexOf("@media (max-width: 760px)"));
  assert.match(mobile, /:root\[data-skin="tray"\] \.menu \{\s*position: static;/);
});

test("classic desktop keeps header and menu pinned while content scrolls", async () => {
  const [layout, css] = await Promise.all([
    readFile(new URL("../src/layouts/MainLayout/MainLayout.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/layouts/MainLayout/MainLayout.css", import.meta.url), "utf8"),
  ]);

  assert.match(layout, /<div className="main-layout__chrome">[\s\S]*?<Header[\s\S]*?<Menu[\s\S]*?<\/div>/);
  assert.match(css, /@media \(min-width: 761px\) \{\s*:root\[data-skin="classic"\] \.main-layout__chrome \{\s*position: sticky;\s*top: 0;\s*z-index: 40;/);
  assert.doesNotMatch(css, /:root\[data-skin="tray"\] \.main-layout__chrome/);
});

test("tray refinement keeps copy legible and searches flat", async () => {
  const trayCss = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");

  assert.match(trayCss, /:root\[data-skin="tray"\] :is\(\.button, \.menu__link, th, td, p, label,[\s\S]*?overflow-wrap: break-word;/);
  assert.match(trayCss, /:root\[data-skin="tray"\] :is\(h1, h2, h3, \.header__brand-name, \.header__identity-name--mobile\) \{\s*overflow-wrap: break-word;/);
  assert.match(trayCss, /:root\[data-skin="tray"\] :is\(\.header__brand-name, \.header__identity-name--mobile\) \{[\s\S]*?white-space: normal;/);
  assert.match(trayCss, /:is\(\.patient-list__search, \.user-list__search\) \{[^}]*box-shadow: none;/s);
  assert.match(trayCss, /padding-inline: 1\.875rem/);
  assert.doesNotMatch(trayCss, /letter-spacing:\s*-0\.05em/);
});

test("tray labels keep clear of the panel edges", async () => {
  const trayCss = await readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8");

  // O rótulo "Total de pacientes" e seu valor não encostam na borda do card de vidro.
  assert.match(trayCss, /\.dashboard__card \{[^}]*gap: var\(--space-1\);\s*padding: var\(--space-4\);/s);
  // A legenda "Template visual" fica solta, com folga até as opções.
  assert.match(trayCss, /\.theme-picker \{[^}]*gap: var\(--space-4\);/s);
  assert.match(trayCss, /\.theme-picker__legend \{[^}]*padding-bottom: var\(--space-1\);/s);
});

test("the home icon uses explicit strokes that survive the classic template", async () => {
  const source = await readFile(new URL("../src/components/Menu/MenuIcon.jsx", import.meta.url), "utf8");
  const homeBlock = source.slice(source.indexOf("home: ["), source.indexOf("calendar: ["));
  assert.doesNotMatch(homeBlock, /M3 10\.75 12 3l9 7\.75/);
  assert.match(homeBlock, /M3\.25 10\.75L12 3\.5/);
  assert.match(homeBlock, /M12 3\.5L20\.75 10\.75/);
  assert.match(homeBlock, /M9\.75 20\.5v-6\.25h4\.5V20\.5/);
});
