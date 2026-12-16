import { CHARACTERS, validateCharacters } from '../src/characters'
import { SHOOTER } from './fixtures/shooter'
import { TESTER } from './fixtures/tester'

// Test-only fixture characters (the old bruiser and gecko data), registered so tests can name
// them in createGame/step without passing defs. Not part of the shipped roster.
CHARACTERS.tester = TESTER
CHARACTERS.shooter = SHOOTER
validateCharacters(CHARACTERS)
