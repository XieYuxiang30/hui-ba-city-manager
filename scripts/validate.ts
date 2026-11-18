import { formatValidationIssues, validateAllConfig } from '../src/config/validator';

const issues = validateAllConfig();
console.log(formatValidationIssues(issues));
if (issues.length > 0) {
  process.exitCode = 1;
}
