export default {
    fetch(request, env) {
        return env.TSJ_ADMIN.fetch(request);
    },
};
