export const go = (view, param) => { location.hash = '/' + view + (param ? '/' + encodeURIComponent(param) : '') }
