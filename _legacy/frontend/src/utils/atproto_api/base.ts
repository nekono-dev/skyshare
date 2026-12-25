export const defaultService = "https://bsky.social"
const xrpcurl = `${defaultService}/xrpc`
export const getEndpoint = (path: string): string => {
    return `${xrpcurl}/${path}`
}
export namespace com_atproto {
    export const url = "com.atproto"
    export namespace repo {
        export const url = `${com_atproto.url}.repo`
        export const getRecord = `${com_atproto.repo.url}.getRecord`
    }
    export namespace server {
        export const url = `${com_atproto.url}.server`
        export const deleteSession = `${com_atproto.server.url}.deleteSession`
    }
    export namespace identity {
        export const url = `${com_atproto.url}.identity`
        export const resolveHandle = `${com_atproto.identity.url}.resolveHandle`
    }
}

export namespace app_bsky {
    export const url = "app.bsky"
    export namespace feed {
        export const url = `${app_bsky.url}.feed`
        export const post = `${app_bsky.feed.url}.post`
    }
}
export default getEndpoint
