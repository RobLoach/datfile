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
})
