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

const isEntryField = function (token) {
	return token !== undefined && entryFields.has(token.toLowerCase())
}

const count = function (string, character) {
	return string.split(character).length - 1
}

// Split a line into tokens, keeping quoted values intact. Parentheses that
// don't balance within a token are split off, so "game(" and "1)" become two
// tokens while "Foo_(USA)" stays whole.
const tokenize = function (line) {
	const tokens = []
	for (let word of line.match(/"[^"]*"|\S+/g) || []) {
		const before = []
		const after = []
		let balance = word.charAt(0) === '"' ? 0 : count(word, '(') - count(word, ')')
		while (balance !== 0) {
			const paren = balance > 0 ? '(' : ')'
			if (word.charAt(0) === paren) {
				before.push(paren)
				word = word.slice(1)
			} else if (word.charAt(word.length - 1) === paren) {
				after.unshift(paren)
				word = word.slice(0, -1)
			} else {
				break
			}

			balance += balance > 0 ? -1 : 1
		}

		tokens.push(...before, ...(word ? [word] : []), ...after)
	}

	return tokens
}

const depthChange = function (tokens) {
	return tokens.reduce((change, token) => change + (token === '(') - (token === ')'), 0)
}

const getEntryDetail = function (tokens) {
	const output = {}
	tokens = tokens.slice(2).filter(token => token !== '(' && token !== ')')
	let i = 0
	while (i < tokens.length) {
		if (isEntryField(tokens[i])) {
			const key = tokens[i].toLowerCase()
			if (i + 1 < tokens.length && output[key] === undefined) {
				output[key] = replaceSurroundingQuotes(tokens[i + 1])
			}

			i += 2
		} else {
			// Skip an unknown field and its value, or a stray word such as the
			// rest of an unquoted name or a DOSCenter time.
			i += isEntryField(tokens[i + 1]) ? 1 : 2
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

		// "entries" holds the parsed entries, so don't let a header replace it.
		if (name !== 'entries') {
			output[name] = value
		}
	}

	return output
}

const addEntry = function (currentEntry, tokens) {
	if (currentEntry) {
		currentEntry.entries.push(getEntryDetail(tokens))
	}
}

const readLine = function (line) {
	const tokens = tokenize(line)

	// Buffer multi-line entries until their parentheses are balanced.
	if (this.pendingEntry) {
		this.pendingEntry.push(...tokens)
		this.pendingDepth += depthChange(tokens)
		if (this.pendingDepth <= 0) {
			addEntry(this.currentEntry, this.pendingEntry)
			this.pendingEntry = null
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
			this.pendingEntry = tokens
			this.pendingDepth = change
		} else {
			addEntry(this.currentEntry, tokens)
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
	} else if (this.currentEntry) {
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
	if (this.pendingEntry) {
		addEntry(this.currentEntry, this.pendingEntry)
		this.pendingEntry = null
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
		lineReader.depth = 0
		lineReader.pendingEntry = null
		lineReader.pendingDepth = 0
		lineReader.on('line', function (line) {
			try {
				readLine.call(this, line)
			} catch (error) {
				readError.call(this, error)
			}
		})
		lineReader.on('error', readError)
		lineReader.on('close', readClose)
	})
}

module.exports = parse
