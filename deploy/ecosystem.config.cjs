const home = require('node:os').homedir()
// The copy of the site deploy/deploy.sh is deploying.
const site = process.env.PAKSKE_SITE || 'pakske'
const state = `${home}/.local/share/${site}`

module.exports = {
  apps: [
    {
      name: site,
      cwd: `${state}/current`,
      script: '.output/server/index.mjs',
      // Pakske's own Node, not the Pi's: see deploy/node-version
      interpreter: `${state}/node/current/bin/node`,
      node_args: `--env-file=${home}/.config/${site}.env`,
      env: { NODE_ENV: 'production' },
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
}
