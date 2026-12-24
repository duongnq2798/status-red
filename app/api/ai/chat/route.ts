import { handle, parseChatInput } from '../input';

export const POST = (request: Request) => handle(request, parseChatInput, (ai, input) => ai.chat(input));
