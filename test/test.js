const path = require('path')
const assert = require('assert')
const mocha = require('mocha')
const datfile = require('..')

const {describe, it} = mocha

describe('robloach-datfile', () => {
	describe('test', () => {
		const file = path.join(__dirname, 'test.dat')
		it('should find the header information', done => {
			datfile.parseFile(file).then(database => {
				assert.strictEqual(database[0].name, 'Nintendo - Game Boy')
				done()
			}).catch(error => {
				done(error)
			})
		})
	})
	describe('test2', () => {
		const test2 = path.join(__dirname, 'test2.dat')
		it('should find game header information', done => {
			datfile.parseFile(test2).then(database => {
				assert.strictEqual(database[1].name, 'sfinx')
				done()
			}).catch(error => {
				done(error)
			})
		})
	})
	describe('test3', () => {
		const test3 = path.join(__dirname, 'test3.dat')
		it('should find game crc information', done => {
			datfile.parseFile(test3).then(database => {
				assert.strictEqual(database[1].entries[0].crc, '8f7abb81')
				done()
			}).catch(error => {
				done(error)
			})
		})
	})
	describe('test4', () => {
		const test4 = path.join(__dirname, 'test4.dat')
		it('should find game crc information', done => {
			const options = {
				ignoreHeader: true,
			}
			datfile.parseFile(test4, options).then(database => {
				assert.strictEqual(database[0].entries[0].name, 'dinothawr.game')
				done()
			}).catch(error => {
				done(error)
			})
		})
	})
	describe('doublespace', () => {
		const doublespace = path.join(__dirname, 'doublespace.dat')
		it('should find game crc information', done => {
			const options = {
				ignoreHeader: true,
			}
			datfile.parseFile(doublespace, options).then(database => {
				assert.strictEqual(database[2].entries[1].crc, '026e1651')
				done()
			}).catch(error => {
				done(error)
			})
		})
	})
	describe('serial', () => {
		const serial = path.join(__dirname, 'serial.dat')
		it('should find game serial information', done => {
			const options = {
				ignoreHeader: true,
			}
			datfile.parseFile(serial, options).then(database => {
				assert.strictEqual(database[0].entries[0].name, '007 Shitou - The Duel (Japan) (En).md')
				assert.strictEqual(database[0].entries[0].serial, 'T-48073-00')
				done()
			}).catch(error => {
				done(error)
			})
		})
	})
	describe('multiline rom', () => {
		const multilineRom = path.join(__dirname, 'multiline-rom.dat')
		it('should parse rom entries split across multiple lines', done => {
			const options = {
				ignoreHeader: true,
			}
			datfile.parseFile(multilineRom, options).then(database => {
				assert.strictEqual(database[0].entries[0].name, 'multi-line.bin')
				assert.strictEqual(database[0].entries[0].size, '1234')
				assert.strictEqual(database[0].entries[0].crc, 'A1B2C3D4')
				assert.strictEqual(database[0].entries[0].sha1, '0123456789ABCDEF0123456789ABCDEF01234567')
				done()
			}).catch(error => {
				done(error)
			})
		})
	})
	describe('entry whitespace', () => {
		it('should accept spaces and tabs after name and keep DOSCenter Name: support', async () => {
			const database = await datfile.parse([
				'  name  "A  B"',
				'\tname\t"Two"',
				'\tName:Three',
				'  Name: "Four"',
			].join('\n'))

			assert.deepStrictEqual(database.map(game => game.name), ['A  B', 'Two', 'Three', 'Four'])
		})

		it('should only start a new game with a name field at the start of the line', async () => {
			const database = await datfile.parse([
				'game (',
				'  name "Example"',
				'  description "A  name in a description"',
				'  rom  (  name  "one.bin" size  1 )',
				'  file\t( name "two  name here.bin" size 2 )',
				')',
			].join('\n'))

			assert.deepStrictEqual(database, [{
				name: 'Example',
				description: 'A  name in a description',
				entries: [
					{name: 'one.bin', size: '1'},
					{name: 'two  name here.bin', size: '2'},
				],
			}])
		})

		it('should not read fields from inside a quoted filename', async () => {
			const database = await datfile.parse([
				'game (',
				'  name "Example"',
				'  rom ( name "Demo size 512 crc ABCD.bin" size 12 crc 01234567 )',
				')',
			].join('\n'))

			assert.deepStrictEqual(database[0].entries, [
				{name: 'Demo size 512 crc ABCD.bin', size: '12', crc: '01234567'},
			])
		})

		it('should preserve quoted whitespace in multiline entries with mixed separators', async () => {
			const database = await datfile.parse([
				'game (',
				'\tname "Example"',
				'\trom (',
				'\t\tname\t"A  B.bin"',
				'\t\tsize    12',
				'\t\tserial "AA  01"',
				'\t)',
				')',
			].join('\r\n'))

			assert.deepStrictEqual(database[0].entries, [
				{name: 'A  B.bin', size: '12', serial: 'AA  01'},
			])
		})

	})
	describe('parser edge cases', () => {
		it('should not shift fields after an unknown field whose value is a field name', async () => {
			const database = await datfile.parse('game (\n\tname "G"\n\trom ( name x.bin merge y.bin size 5 )\n)')
			assert.deepStrictEqual(database[0].entries, [{name: 'x.bin', size: '5'}])
		})

		it('should keep a header value ending in a parenthesis', async () => {
			const database = await datfile.parse('game (\n\tname "G"\n\tdescription Foo\t(USA)\n)')
			assert.deepStrictEqual(database, [{name: 'G', description: 'Foo\t(USA)'}])
		})

		it('should keep non-decimal sizes', async () => {
			const database = await datfile.parse('game (\n\tname "G"\n\trom ( name "a" size 0x10 crc 1 )\n)')
			assert.deepStrictEqual(database[0].entries, [{name: 'a', size: '0x10', crc: '1'}])
		})

		it('should not start a game from a name inside a nested block', async () => {
			const database = await datfile.parse([
				'game (',
				'\tname "G"',
				'\tdisk (',
				'\t\tname "d1"',
				'\t\tsha1 abc',
				'\t)',
				')',
			].join('\n'))
			assert.deepStrictEqual(database, [{name: 'G', entries: [{name: 'd1', sha1: 'abc'}]}])
		})

		it('should parse tab-separated header fields', async () => {
			const database = await datfile.parse('game (\n\tname "G"\n\tdescription\t"Tab desc"\n)')
			assert.deepStrictEqual(database, [{name: 'G', description: 'Tab desc'}])
		})

		it('should not close a multi-line entry on an unquoted value ending in a parenthesis', async () => {
			const database = await datfile.parse([
				'game (',
				'\tname "G"',
				'\trom (',
				'\t\tname Foo_(USA)',
				'\t\tsize 1',
				'\t)',
				')',
			].join('\n'))
			assert.deepStrictEqual(database, [{name: 'G', entries: [{name: 'Foo_(USA)', size: '1'}]}])
		})

		it('should keep an entry left open at the end of the file', async () => {
			const database = await datfile.parse('game (\n\tname "G"\n\trom (\n\t\tname "x.bin"\n\t\tsize 1')
			assert.deepStrictEqual(database[0].entries, [{name: 'x.bin', size: '1'}])
		})

		it('should strip quotes from every entry value', async () => {
			const database = await datfile.parse('game (\n\tname "G"\n\trom ( name x size 1 crc "ABCD1234" )\n)')
			assert.deepStrictEqual(database[0].entries, [{name: 'x', size: '1', crc: 'ABCD1234'}])
		})
		it('should close an entry on a parenthesis attached to the last value', async () => {
			const database = await datfile.parse('game (\n\tname "A"\n\trom ( name a.bin size 1)\n\trom ( name c size 3 )\n)')
			assert.deepStrictEqual(database[0].entries, [{name: 'a.bin', size: '1'}, {name: 'c', size: '3'}])
		})

		it('should open blocks written without a space before the parenthesis', async () => {
			const database = await datfile.parse([
				'game(',
				'\tname "A"',
				'\trom (name a size 1)',
				'\trom(',
				'\t\tname m',
				'\t)',
				')',
			].join('\n'))
			assert.deepStrictEqual(database, [{name: 'A', entries: [{name: 'a', size: '1'}, {name: 'm'}]}])
		})

		it('should keep later fields after an unquoted name with a space', async () => {
			const database = await datfile.parse('game (\n\tname "A"\n\trom ( name Foo Bar.bin size 1 crc 12 )\n)')
			assert.deepStrictEqual(database[0].entries, [{name: 'Foo', size: '1', crc: '12'}])
		})

		it('should not let an entries header replace the entries', async () => {
			const database = await datfile.parse('game (\n\tname "A"\n\tentries foo\n\trom ( name a size 1 )\n)')
			assert.deepStrictEqual(database, [{name: 'A', entries: [{name: 'a', size: '1'}]}])
		})

		it('should ignore header lines before the first name', async () => {
			const database = await datfile.parse('\tdescription x\ngame (\n\tname "A"\n)')
			assert.deepStrictEqual(database, [{name: 'A'}])
		})
	})
})
