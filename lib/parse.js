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

const getLineDetail = function (line) {
	const output = {}
	const trimmedLine = line.trim()

	// Check if this is a "file" or "rom" entry
	if (trimmedLine.length > 3 && trimmedLine.charAt(trimmedLine.length - 1) === ')') {
		const match = trimmedLine.match(/\S+\s+\((.+)\)/i)
		if (match) {
			// Keep quoted values intact: spaces and field names inside them are data.
			const tokens = match[1].match(/"[^"]*"|\S+/g) || []
			for (let i = 0; i + 1 < tokens.length; i++) {
				const key = tokens[i].toLowerCase()
				if (!entryFields.has(key)) {
					continue
				}

				const value = tokens[++i]
				if (output[key] !== undefined || (key === 'size' && !/^\d+$/.test(value))) {
					continue
				}

				output[key] = key === 'name' || key === 'serial' ? replaceSurroundingQuotes(value) : value
			}

			output.lineType = 'entry'
		}
	} else if (line.charAt(0) === '\t' || line.substring(0, 2) === '  ') {
		// Header information
		const result = line.match(/(\t|\s\s)(\S+) (.+)/i)
		if (result) {
			output.lineType = 'header'
			let name = result[2]
			let value = result[3]
			name = name.trim().toLowerCase()
			value = value.trim()
			// Replace beginning and end quotes if needed
			if (value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') {
				value = value.substr(1, value.length - 2)
			}

			// Replace the ending : if needed.
			if (name.charAt(name.length - 1) === ':') {
				name = name.substr(0, name.length - 1)
			}

			output[name] = value
		}
	}

	return output
}

const isEntryLine = function (line) {
	return /^\s*(?:rom|file)\s+\(/.test(line)
}

const hasCompleteEntry = function (line) {
	const trimmedLine = line.trim()
	return trimmedLine.charAt(trimmedLine.length - 1) === ')'
}

const readLine = function (line) {
	if (this.pendingEntryLine) {
		this.pendingEntryLine += ` ${line.trim()}`
		if (!hasCompleteEntry(this.pendingEntryLine)) {
			return
		}

		const details = getLineDetail(this.pendingEntryLine)
		delete details.lineType
		this.currentEntry.entries.push(details)
		this.pendingEntryLine = null
		return
	}

	if (line.indexOf('\t') === 0 || line.substring(0, 2) === '  ') {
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
			if (isEntryLine(line) && !hasCompleteEntry(line)) {
				this.pendingEntryLine = line.trim()
				return
			}

			// Retrieve the line information detail
			const details = getLineDetail(line)
			switch (details.lineType) {
				case 'header':
					delete details.lineType
					extend(this.currentEntry, details)
					break
				case 'entry':
					delete details.lineType
					this.currentEntry.entries.push(details)
					break
				default:
					// Ignore
					break
			}
		}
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
		lineReader.pendingEntryLine = null
		lineReader.on('line', readLine)
		lineReader.on('error', readError)
		lineReader.on('close', readClose)
	})
}

module.exports = parse
