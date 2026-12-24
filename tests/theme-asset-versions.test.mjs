import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SECTIONS = ['hero-overlap', 'content-about', 'features-numbers', 'team-testimonials', 'cta-contact', 'pricing-portfolio', 'phone-slider'];

/** Runs one loader with the plugin at 1.2.3, Magic Hat at 9.9.9 and a child theme at 0.1.0; returns file => version. */
function loadedVersions(file, className, method) {
  const theme = mkdtempSync(join(tmpdir(), 'magic-hat-'));
  try {
    for (const dir of ['assets/css/sections', 'assets/js']) mkdirSync(join(theme, dir), { recursive: true });
    for (const name of SECTIONS) writeFileSync(join(theme, `assets/css/sections/${name}.css`), '');
    writeFileSync(join(theme, 'assets/css/variables.css'), '');
    writeFileSync(join(theme, 'assets/js/phone-slider.js'), '');
    const output = execFileSync('php', ['-r', `
      define('WPINC', 'wp-includes'); define('ABSPATH', '/');
      class Fake_Theme { public $v; function __construct($v) { $this->v = $v; } function get($field) { return $this->v; } }
      function get_template() { return 'xophz-magic-hat'; }
      function wp_get_theme($slug = null) { return new Fake_Theme('xophz-magic-hat' === $slug ? '9.9.9' : '0.1.0'); }
      function get_template_directory() { return ${JSON.stringify(theme)}; }
      function get_template_directory_uri() { return 'theme:'; }
      function plugin_dir_url($file) { return 'plugin:/'; }
      function plugin_dir_path($file) { return '/nowhere/'; }
      function wp_style_is() { return false; }
      function wp_script_is() { return false; }
      function wp_enqueue_media() {}
      function is_customize_preview() { return true; }
      class Loaded extends Exception {}
      function get_queried_object_id() { throw new Loaded(); }
      function wp_add_inline_style() { throw new Loaded(); }
      function wp_get_global_stylesheet() { throw new Loaded(); }
      $seen = array();
      function wp_enqueue_style($handle, $src = '', $deps = array(), $ver = null) { global $seen; if ($src) $seen[$src] = $ver; }
      function wp_enqueue_script($handle, $src = '', $deps = array(), $ver = null) { global $seen; if ($src) $seen[$src] = $ver; }
      require ${JSON.stringify(join(pluginRoot, file))};
      try { (new ${className}('magic-wand', '1.2.3'))->${method}(); } catch (Loaded $e) {}
      echo "\\nRESULT" . json_encode($seen);
    `], { encoding: 'utf8' });
    return JSON.parse(output.slice(output.indexOf('RESULT') + 6));
  } finally {
    rmSync(theme, { recursive: true, force: true });
  }
}

const PUBLIC = ['public/class-xophz-compass-magic-wand-public.php', 'Xophz_Compass_Magic_Wand_Public'];
const ADMIN = ['admin/class-xophz-compass-magic-wand-admin.php', 'Xophz_Compass_Magic_Wand_Admin'];

for (const [name, target, method, count] of [
  ['public pages', PUBLIC, 'enqueue_styles', 7],
  ['the live preview', PUBLIC, 'enqueue_preview_scripts', 8],
  ['the Customizer', ADMIN, 'customize_controls_scripts', 7],
]) {
  test(`theme files carry the theme's version on ${name}`, () => {
    const versions = Object.entries(loadedVersions(...target, method));
    const theme = versions.filter(([src]) => src.startsWith('theme:') && !src.includes('font-awesome'));
    assert.equal(theme.length, count);
    for (const [src, version] of theme) assert.equal(version, '9.9.9', src);
    for (const [src, version] of versions.filter(([src]) => src.startsWith('plugin:'))) assert.equal(version, '1.2.3', src);
  });
}
