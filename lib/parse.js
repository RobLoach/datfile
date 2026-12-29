const readline = require('readline')
const stream = require('stream')
const extend = require('extend-shallow')

const replaceSurroundingQuotes = function (string) {
	if (string.charAt(0) === '"' && string.charAt(string.length - 1) === '"') {
		string = string.substr(1, string.length - 2)
	}

	return string
}

const entryFields = new Set(['name', 'size', 'crc', 'md5', 'sha1', 'serial'])

// Split a line into tokens, keeping quoted values intact.
const tokenize = function (line) {
	return line.match(/"[^"]*"|\S+/g) || []
}

// The change in parenthesis depth, counting only standalone ( and ) tokens.
const depthChange = function (tokens) {
	return tokens.filter(token => token === '(').length - tokens.filter(token => token === ')').length
}

const getEntryDetail = function (line) {
	const output = {}
	const tokens = tokenize(line).slice(2).filter(token => token !== '(' && token !== ')')
	for (let i = 0; i + 1 < tokens.length; i += 2) {
		const key = tokens[i].toLowerCase()
		const value = replaceSurroundingQuotes(tokens[i + 1])

		// DOSCenter dates carry a separate time token.
		if (key === 'date' && /^\d+:\d+(?::\d+)?$/.test(tokens[i + 2])) {
			i++
		}

		if (entryFields.has(key) && output[key] === undefined) {
			output[key] = value
		}
	}

	return output
}

const getHeaderDetail = function (line) {
	const output = {}
	const result = line.match(/^\s*(\S+)\s+(.+)$/)
	if (result) {
		let name = result[1].toLowerCase()
		const value = replaceSurroundingQuotes(result[2].trim())

		// Replace the ending : if needed.
		if (name.charAt(name.length - 1) === ':') {
			name = name.substr(0, name.length - 1)
		}

		output[name] = value
	}

	return output
}

const addEntry = function (line) {
	if (this.currentEntry) {
		this.currentEntry.entries.push(getEntryDetail(line))
	}
}

const readLine = function (line) {
	const tokens = tokenize(line)

	// Buffer multi-line entries until their parentheses are balanced.
	if (this.pendingEntryLine) {
		this.pendingEntryLine += ` ${line.trim()}`
		this.pendingDepth += depthChange(tokens)
		if (this.pendingDepth <= 0) {
			this.addEntry(this.pendingEntryLine)
			this.pendingEntryLine = null
		}

		return
	}

	// Blocks such as "game (" at the top level only change the depth.
	if (tokens[1] === '(' && this.depth === 0) {
		this.depth += depthChange(tokens)
		return
	}

	if (tokens.length === 1 && tokens[0] === ')') {
		this.depth = Math.max(0, this.depth - 1)
		return
	}

	if (!/^\s/.test(line)) {
		return
	}

	// Nested blocks such as "rom (" are entries of the current game.
	if (tokens[1] === '(') {
		const change = depthChange(tokens)
		if (change > 0) {
			this.pendingEntryLine = line.trim()
			this.pendingDepth = change
		} else {
			this.addEntry(line)
		}

		return
	}

	// Check if we are entering a new game entry.
	const nameMatch = line.match(/^\s*(?:name\s+|Name:)(.*)$/)
	if (nameMatch) {
		this.addCurrentEntry()

		// Start up a new entry.
		this.currentEntry = {
			name: replaceSurroundingQuotes(nameMatch[1].trim()),
			entries: [],
		}
	} else {
		extend(this.currentEntry, getHeaderDetail(line))
	}
}

const readError = function (error) {
	// Force a close of the stream and reject the Promise.
	this.close()
	this.reject(error)
}

const addCurrentEntry = function () {
	// If there is no current entry, skip.
	if (!this.currentEntry) {
		return false
	}

	// If we are to ignore the first entry.
	if (this.options.ignoreHeader) {
		this.options.ignoreHeader = false
		return false
	}

	// Delete the entries if they're empty.
	if (this.currentEntry && this.currentEntry.entries.length === 0) {
		delete this.currentEntry.entries
	}

	// Add the entry to the database.
	return this.database.push(this.currentEntry)
}

const readClose = function () {
	// Keep an entry left open at the end of the file.
	if (this.pendingEntryLine) {
		this.addEntry(this.pendingEntryLine)
		this.pendingEntryLine = null
	}

	this.addCurrentEntry()

	// Output the database
	this.resolve(this.database)
}

const parse = function (input, options) {
	// Prepare the options.
	options = options || {}
	options.ignoreHeader = options.ignoreHeader || false

	return new Promise((resolve, reject) => {
		// Convert any strings into a stream.
		if (typeof input === 'string') {
			const string = input
			input = new stream.Readable()
			input.push(string)
			input.push(null)
		}

		// Build the line reader.
		const lineReader = readline.createInterface({
			input,
		})

		// Set up the events.
		lineReader.options = options || {}
		lineReader.database = []
		lineReader.reject = reject
		lineReader.resolve = resolve
		lineReader.addCurrentEntry = addCurrentEntry
		lineReader.addEntry = addEntry
		lineReader.depth = 0
		lineReader.pendingEntryLine = null
		lineReader.pendingDepth = 0
		lineReader.on('line', readLine)
		lineReader.on('error', readError)
		lineReader.on('close', readClose)
	})
}

module.exports = parse
