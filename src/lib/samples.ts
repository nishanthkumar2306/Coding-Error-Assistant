import type { SupportedLanguage } from '../types';

export const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  r: 'R',
};

export const LANGUAGE_EXTENSIONS: Record<SupportedLanguage, string> = {
  python: '.py',
  javascript: '.js',
  c: '.c',
  cpp: '.cpp',
  java: '.java',
  r: '.R',
};

export const DEFAULT_CODE_SAMPLES: Record<SupportedLanguage, string> = {
  python: `def calculate_average(numbers):
    total = 0
    for n in numbers:
        total += n
    return total / len(numbers)

scores = [84, 92, 78, 95, 88]
avg = calculate_average(scores)
print(f"Average score: {avg:.2f}")
`,
  javascript: `function findMax(numbers) {
  let max = numbers[0];
  for (let i = 1; i < numbers.length; i++) {
    if (numbers[i] > max) {
      max = numbers[i];
    }
  }
  return max;
}

const values = [14, 72, 39, 91, 56];
console.log("Maximum value:", findMax(values));
`,
  c: `#include <stdio.h>

int factorial(int n) {
    int result = 1;
    for (int i = 2; i <= n; i++) {
        result *= i;
    }
    return result;
}

int main(void) {
    int n = 5;
    printf("%d! = %d\\n", n, factorial(n));
    return 0;
}
`,
  cpp: `#include <iostream>
#include <vector>

int main() {
    std::vector<int> nums = {3, 7, 11, 15};
    int sum = 0;
    for (int x : nums) {
        sum += x;
    }
    std::cout << "Total sum: " << sum << std::endl;
    return 0;
}
`,
  java: `public class Main {
    public static void main(String[] args) {
        int[] values = {4, 8, 15, 16, 23, 42};
        int sum = 0;
        for (int v : values) {
            sum += v;
        }
        System.out.println("Sum: " + sum);
    }
}
`,
  r: `scores <- c(82, 91, 76, 88, 95)
avg_score <- mean(scores)
cat("Average:", avg_score, "\\n")
`,
};

export const BUGGY_DEMO_SAMPLES: Record<SupportedLanguage, string> = {
  python: `def add_item(item, bucket=[]):
    bucket.append(item)
    return bucket

def greet(name)
    print "Hello " + name

if total == None:
    print(unknown_var)
`,
  javascript: `var count = 0
function check(val) {
  if (val == "10") {
    console.log("Matched loose equality");
  }
  const el = document.getElementById("out");
  el.innerHTML = val;
}
check(10);
`,
  c: `int main(void) {
    char name[32];
    gets(name);
    printf("Hello %s\\n", name)
    return 0;
}
`,
  cpp: `int main() {
    int x = 5;
    cout << x << endl
    return 0;
}
`,
  java: `public class Main {
    public static void main(String[] args) {
        String a = "hello";
        if (a == "hello") {
            System.out.println("Match")
        }
    }
}
`,
  r: `flag <- T
values <- c(1, 2, 3
print(sum(values))
`,
};

export function formatCodeSimple(code: string, language: SupportedLanguage): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  if (language === 'python') {
    return lines.map((l) => l.replace(/\t/g, '    ').trimEnd()).join('\n').trimEnd() + '\n';
  }
  let indent = 0;
  const formatted: string[] = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) {
      formatted.push('');
      continue;
    }
    if (/^[}\])]/.test(t)) {
      indent = Math.max(0, indent - 1);
    }
    formatted.push('  '.repeat(indent) + t);
    const opens = (t.match(/\{/g) || []).length;
    const closes = (t.match(/\}/g) || []).length;
    if (opens > closes) {
      indent += opens - closes;
    }
  }
  return formatted.join('\n').trimEnd() + '\n';
}
