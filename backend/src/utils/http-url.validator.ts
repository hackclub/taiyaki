import { IsUrl, ValidationOptions } from 'class-validator';

/**
 * A link a browser will open as a web page: it has to start with http:// or
 * https://. Use this, not a bare `@IsUrl()`, for any URL that ends up in an
 * `href` or an iframe `src`.
 *
 * `@IsUrl()` alone doesn't need a scheme, so it reads the `javascript:` in
 * "\u0001javascript:'@example.com/';…" as a username and accepts it, while
 * browsers drop the leading control character and run it as a script.
 */
export function IsHttpUrl(validationOptions?: ValidationOptions) {
  return IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    {
      message: '$property must be a link starting with http:// or https://',
      ...validationOptions,
    },
  );
}
