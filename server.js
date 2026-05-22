const express = require('express')
const http = require('http')
const WebSocket = require('ws')
const pty = require('node-pty')
const cors = require('cors')
const { exec } = require('child_process')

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
    } catch (err) {
      console.error(err)
    }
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

  exec(
    command,
    {
      shell: true,
      timeout: 0,
      maxBuffer: 50 * 1024 * 1024
    },
    (error, stdout, stderr) => {
      res.json({
        success: !error,
        stdout,
        stderr,
        error: error ? error.message : null
      })
    }
  )
})

app.get('/', (req, res) => {
  res.json({
    name: 'Live Terminal API',
    websocket: 'ws://localhost:5000/terminal',
    endpoints: {
      exec: 'POST /api/exec'
    }
  })
})

server.listen(5000, '0.0.0.0', () => {
  console.log('Server running on http://0.0.0.0:5000')
  console.log('WebSocket endpoint ws://0.0.0.0:5000/terminal')
})
