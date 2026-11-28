<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Router
{
    /** @var array<int, array{method: string, regex: string, handler: callable, keys: array<int, string>}> */
    private array $routes = [];

    public function add(string $method, string $pattern, callable $handler): void
    {
        $keys = [];
        $regex = preg_replace_callback(
            '#\{([a-zA-Z_][a-zA-Z0-9_]*)\}#',
            static function (array $match) use (&$keys): string {
                $keys[] = $match[1];
                return '(?P<' . $match[1] . '>[^/]+)';
            },
            $pattern
        );
        $this->routes[] = [
            'method' => strtoupper($method),
            'regex' => '#^' . $regex . '$#',
            'handler' => $handler,
            'keys' => $keys,
        ];
    }

    public function dispatch(string $method, string $path): void
    {
        $method = strtoupper($method);
        foreach ($this->routes as $route) {
            if ($route['method'] !== $method) {
                continue;
            }
            if (preg_match($route['regex'], $path, $matches) !== 1) {
                continue;
            }
            $params = [];
            foreach ($route['keys'] as $key) {
                $params[$key] = $matches[$key] ?? null;
            }
            ($route['handler'])($params);
            return;
        }
        throw new ApiException('not_found', 'The requested endpoint does not exist.', 404);
    }
}
