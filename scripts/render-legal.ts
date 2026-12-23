import { writeFileSync } from 'node:fs';
import { PRIVACY, TERMS, renderLegalMarkdown } from '../src/legal';

writeFileSync('store/privacy-policy.md', renderLegalMarkdown(PRIVACY));
writeFileSync('store/terms.md', renderLegalMarkdown(TERMS));
