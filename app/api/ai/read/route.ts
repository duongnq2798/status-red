import { handle, parseReadInput } from '../input';

export const POST = (request: Request) => handle(request, parseReadInput, (ai, input) => ai.read(input));
