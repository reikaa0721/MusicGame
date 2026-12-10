import type {NextConfig} from 'next'
const config:NextConfig={
  serverExternalPackages:['@electric-sql/pglite'],
  outputFileTracingIncludes:{'/api/**/*':['./db/*.sql']},
  poweredByHeader:false,
}
export default config
