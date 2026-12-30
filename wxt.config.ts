import { defineConfig } from 'wxt';
import fs from 'node:fs';
import path from 'node:path';

function buildPrismBundle() {
  return [
    fs.readFileSync('node_modules/prismjs/prism.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-c.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-cpp.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-csharp.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-java.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-python.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-bash.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-json.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-typescript.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-go.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-rust.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-markup-templating.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-php.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-ruby.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-sql.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-yaml.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-toml.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-markdown.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-latex.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-swift.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-kotlin.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-elixir.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-haskell.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-lua.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-matlab.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-diff.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-docker.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-nginx.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-r.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-scala.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-powershell.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-batch.min.js', 'utf8'),
    fs.readFileSync('node_modules/prismjs/components/prism-ini.min.js', 'utf8'),
  ].join('\n');
}

export default defineConfig({
  zip: {
    artifactTemplate: '{{name}}-{{browser}}.zip',
  },
  hooks: {
    'build:publicAssets': (_wxt, files) => {
      files.push(
        {
          absoluteSrc: path.resolve('node_modules/html2canvas/dist/html2canvas.min.js'),
          relativeDest: 'content/lib/html2canvas.min.js',
        },
        {
          absoluteSrc: path.resolve('node_modules/katex/dist/katex.min.css'),
          relativeDest: 'content/lib/katex/katex.min.css',
        },
        {
          absoluteSrc: path.resolve('node_modules/prismjs/themes/prism-tomorrow.min.css'),
          relativeDest: 'content/lib/prismjs/prism-tomorrow.min.css',
        },
      );
      for (const file of fs.readdirSync('node_modules/katex/dist/fonts')) {
        if (file.endsWith('.woff2')) {
          files.push({
            absoluteSrc: path.resolve('node_modules/katex/dist/fonts', file),
            relativeDest: `content/lib/katex/fonts/${file}`,
          });
        }
      }
    },
    'zip:start': (wxt) => {
      if (wxt.config.browser === 'chrome') {
        wxt.config.zip.artifactTemplate = '{{name}}-chromium.zip';
      }
    },
    'build:manifestGenerated': (wxt, manifest) => {
      if (manifest.options_ui) {
        manifest.options_ui.open_in_tab = true;
      }
      if (wxt.config.browser === 'firefox' && manifest.sidebar_action) {
        manifest.sidebar_action.default_icon = {
          '16': 'icons/icon16.png',
          '48': 'icons/icon48.png',
          '128': 'icons/icon128.png',
        };
        manifest.sidebar_action.default_title = '__MSG_extensionShortName__';
        manifest.sidebar_action.open_at_install = false;
      }
      if (wxt.config.browser === 'safari') {
        delete manifest.side_panel;
        if (Array.isArray(manifest.permissions)) {
          manifest.permissions = manifest.permissions.filter((p) => p !== 'sidePanel');
        }
        if (manifest.commands) {
          delete manifest.commands.open_sidepanel;
        }
      }
    },
  },
  vite: () => ({
    define: {
      __KATEX_CSS__: JSON.stringify(
        fs.readFileSync('node_modules/katex/dist/katex.min.css', 'utf8'),
      ),
      __KATEX_JS__: JSON.stringify(fs.readFileSync('node_modules/katex/dist/katex.min.js', 'utf8')),
      __AUTO_RENDER_JS__: JSON.stringify(
        fs.readFileSync('node_modules/katex/dist/contrib/auto-render.min.js', 'utf8'),
      ),
      __PRISM_CSS__: JSON.stringify(
        fs.readFileSync('node_modules/prismjs/themes/prism-tomorrow.min.css', 'utf8'),
      ),
      __PRISM_JS__: JSON.stringify(buildPrismBundle()),
    },
    build: {
      modulePreload: false,
    },
    plugins: [
      {
        name: 'escape-non-printable-utf8',
        generateBundle(_options, bundle) {
          for (const file of Object.values(bundle)) {
            if (file.type === 'chunk' && file.code) {
              file.code = file.code.replace(/[\uFDD0-\uFDEF\uFFFE\uFFFF]/g, (match) => {
                return '\\u' + match.charCodeAt(0).toString(16).padStart(4, '0');
              });
            }
          }
        },
      },
    ],
  }),
  manifestVersion: 3,
  manifest: ({ browser }) => {
    const isFirefox = browser === 'firefox';
    const isEdge = browser === 'edge';
    const isSafari = browser === 'safari';

    const permissions = ['activeTab', 'tabs', 'scripting', 'storage', 'contextMenus'];
    if (!isFirefox && !isSafari) {
      permissions.push('sidePanel');
    }

    // Safari has no downloads API
    const optionalPermissions = isSafari ? ['clipboardWrite'] : ['downloads', 'clipboardWrite'];

    const hostPermissions = ['<all_urls>'];

    const baseManifest: any = {
      default_locale: 'en',
      name: isEdge
        ? '__MSG_extensionNameEdge__'
        : isFirefox
          ? '__MSG_extensionNameFirefox__'
          : '__MSG_extensionName__',
      short_name: '__MSG_extensionShortName__',
      description: '__MSG_extensionDescription__',
      homepage_url: 'https://ace.covai.org/',
      permissions,
      optional_permissions: optionalPermissions,
      ...(isSafari
        ? { host_permissions: hostPermissions }
        : { optional_host_permissions: hostPermissions }),
      action: {
        default_popup: 'entrypoints/popup/index.html',
        default_icon: {
          '16': 'icons/icon16.png',
          '48': 'icons/icon48.png',
          '128': 'icons/icon128.png',
        },
      },
      icons: {
        '16': 'icons/icon16.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
      options_ui: {
        page: 'options.html',
        open_in_tab: true,
      },
      options_page: 'options.html',
      commands: {
        _execute_action: {
          suggested_key: {
            default: 'Alt+Shift+A',
            mac: 'Alt+Shift+A',
          },
          description: 'Open AI Chat Exporter popup',
        },
        copy_markdown: {
          suggested_key: {
            default: 'Alt+Shift+C',
            mac: 'Alt+Shift+C',
          },
          description: '__MSG_commandCopyMarkdown__',
        },
        download_markdown: {
          suggested_key: {
            default: 'Alt+Shift+D',
            mac: 'Alt+Shift+D',
          },
          description: '__MSG_commandDownloadMarkdown__',
        },
        open_preview: {
          suggested_key: {
            default: 'Alt+Shift+P',
            mac: 'Alt+Shift+P',
          },
          description: '__MSG_commandOpenPreview__',
        },
        open_sidepanel: {
          description: 'Open AI Chat Exporter side panel',
        },
        transfer_last_target: {
          description: 'Transfer chat to last selected AI or note app',
        },
        copy_json: {
          description: 'Copy chat as JSON',
        },
        download_pdf: {
          description: 'Open PDF export in Workspace',
        },
      },
      web_accessible_resources: [
        {
          resources: [
            'content/chatgpt_helper.js',
            'content/claude_react_reader.js',
            'content/lumo_export_helper.js',
            'content/lib/*',
            'schemas/*',
          ],
          matches: ['<all_urls>'],
        },
      ],
    };

    if (isSafari) {
      delete baseManifest.commands.open_sidepanel;
      baseManifest.browser_specific_settings = {
        safari: {
          strict_min_version: '16.4',
        },
      };
    }
    if (!isFirefox && !isSafari) {
      baseManifest.side_panel = {
        default_path: 'entrypoints/sidepanel/index.html',
      };
    }

    if (isFirefox) {
      baseManifest.sidebar_action = {
        default_panel: 'entrypoints/sidepanel/index.html',
        default_title: '__MSG_extensionShortName__',
        open_at_install: false,
        default_icon: {
          '16': 'icons/icon16.png',
          '48': 'icons/icon48.png',
          '128': 'icons/icon128.png',
        },
      };
      baseManifest.browser_specific_settings = {
        gecko: {
          id: 'ai-chat-exporter@local.dev',
          strict_min_version: '143.0',
          data_collection_permissions: {
            required: ['none'],
          },
        },
        gecko_android: {
          strict_min_version: '143.0',
        },
      };
    }

    return baseManifest;
  },
});
