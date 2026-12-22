/**
 * What the Test button in the settings uses. Addresses that end in ".test" are
 * reserved for testing: nobody can own one, so nothing real is ever opened.
 */
export const PRETEND = {
  scam: 'scam-site.test',
  address: 'rob1ox.test',
  login: 'free-robux.test',
  loginPage: 'pretend-login.html'
}

export const isPretend = (host: string): boolean => host.endsWith('.test')
