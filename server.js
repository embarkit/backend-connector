const express = require('express')
const http = require('http')
const WebSocket = require('ws')
const pty = require('node-pty')
const cors = require('cors')
const { exec } = require('child_process')
const axios = require('axios')
const whois = require('whois-json')

const app = express()
const server = http.createServer(app)

app.use(cors())
app.use(express.json())

const wss = new WebSocket.Server({
  server,
  path: '/terminal'
})

wss.on('connection', (ws) => {
  const shell = process.platform === 'win32'
    ? 'powershell.exe'
    : 'bash'

  const terminal = pty.spawn(shell, [], {
    name: 'xterm-color',
    cols: 120,
    rows: 30,
    cwd: process.env.HOME,
    env: process.env
  })

  terminal.onData((data) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'output',
        data
      }))
    }
  })

  ws.on('message', (msg) => {
    try {
      const parsed = JSON.parse(msg)

      if (parsed.type === 'input') {
        terminal.write(parsed.data)
      }

      if (parsed.type === 'resize') {
        terminal.resize(parsed.cols, parsed.rows)
      }
    } catch {}
  })

  ws.on('close', () => {
    terminal.kill()
  })
})

app.post('/api/exec', (req, res) => {
  const { command } = req.body

  if (!command) {
    return res.status(400).json({
      error: 'command required'
    })
  }

  exec(command, {
    timeout: 30000,
    maxBuffer: 1024 * 1024
  }, (error, stdout, stderr) => {
    res.json({
      success: !error,
      stdout,
      stderr,
      error: error ? error.message : null
    })
  })
})

app.post('/api/python', (req, res) => {
  const { script } = req.body

  if (!script) {
    return res.status(400).json({
      error: 'script required'
    })
  }

  exec(`python3 -c "${script.replace(/"/g, '\\"')}"`, {
    timeout: 30000,
    maxBuffer: 1024 * 1024
  }, (error, stdout, stderr) => {
    res.json({
      success: !error,
      output: stdout,
      stderr,
      error: error ? error.message : null
    })
  })
})

app.post('/api/curl', async (req, res) => {
  try {
    let { url } = req.body

    if (!url) {
      return res.status(400).json({
        error: 'url required'
      })
    }

    if (!url.startsWith('http')) {
      url = 'https://' + url
    }

    const response = await axios.get(url)

    res.json({
      success: true,
      status: response.status,
      headers: response.headers,
      body: typeof response.data === 'object'
        ? JSON.stringify(response.data, null, 2)
        : response.data
    })
  } catch (err) {
    res.json({
      success: false,
      error: err.message
    })
  }
})

app.post('/api/nmap', (req, res) => {
  const { target } = req.body

  if (!target) {
    return res.status(400).json({
      error: 'target required'
    })
  }

  exec(`nmap ${target}`, {
    timeout: 120000,
    maxBuffer: 1024 * 1024
  }, (error, stdout, stderr) => {
    res.json({
      success: !error,
      output: stdout,
      error: stderr || (error ? error.message : null)
    })
  })
})

app.post('/api/whois', async (req, res) => {
  try {
    const { domain } = req.body

    if (!domain) {
      return res.status(400).json({
        error: 'domain required'
      })
    }

    const data = await whois(domain)

    res.json({
      success: true,
      data
    })
  } catch (err) {
    res.json({
      success: false,
      error: err.message
    })
  }
})

app.post('/api/bash', (req, res) => {
  const { command } = req.body

  if (!command) {
    return res.status(400).json({
      error: 'command required'
    })
  }

  exec(command, {
    shell: '/bin/bash',
    timeout: 30000,
    maxBuffer: 1024 * 1024
  }, (error, stdout, stderr) => {
    res.json({
      success: !error,
      stdout,
      stderr,
      error: error ? error.message : null
    })
  })
})

app.get('/', (req, res) => {
  res.json({
    name: 'Live Terminal API',
    websocket: 'ws://localhost:5000/terminal',
    endpoints: {
      exec: 'POST /api/exec',
      bash: 'POST /api/bash',
      python: 'POST /api/python',
      curl: 'POST /api/curl',
      nmap: 'POST /api/nmap',
      whois: 'POST /api/whois'
    }
  })
})

server.listen(5000, () => {
  console.log('Server running on http://localhost:5000')
  console.log('WebSocket endpoint ws://localhost:5000/terminal')
})
