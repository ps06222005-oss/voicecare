import { ExpectedField, ParsedIntent } from '../types/voicecare';
import { parseVoiceCommand } from './IntentParser';

/**
 * Provider abstraction for natural language intent parsing.
 * Default implementation is 100% deterministic, local, and requires zero secret API keys.
 * Optional server-side AI providers may wrap this in the future without breaking offline/keyless use.
 */
export interface IntentParserProvider {
  readonly id: string;
  readonly requiresNetwork: boolean;
  parse(
    transcript: string,
    context?: {
      expectedField?: ExpectedField;
      hasPendingConfirmation?: boolean;
      alternatives?: string[];
    }
  ): Promise<ParsedIntent>;
}

export class DeterministicIntentProvider implements IntentParserProvider {
  public readonly id = 'deterministic-multilingual-v2';
  public readonly requiresNetwork = false;

  public async parse(
    transcript: string,
    context?: {
      expectedField?: ExpectedField;
      hasPendingConfirmation?: boolean;
      alternatives?: string[];
    }
  ): Promise<ParsedIntent> {
    return parseVoiceCommand(transcript, context);
  }
}

export const defaultIntentProvider: IntentParserProvider = new DeterministicIntentProvider();
