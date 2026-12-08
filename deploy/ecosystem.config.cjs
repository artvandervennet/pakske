const home = require('node:os').homedir()
const state = `${home}/.local/share/pakske`

module.exports = {
  apps: [
    {
      name: 'pakske',
      cwd: `${state}/current`,
      script: '.output/server/index.mjs',
      // Pakske's own Node, not the Pi's: see deploy/node-version
      interpreter: `${state}/node/current/bin/node`,
      node_args: `--env-file=${home}/.config/pakske.env`,
      env: { NODE_ENV: 'production' },
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
}
