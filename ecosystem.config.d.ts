export let apps: {
    name: string;
    script: string;
    args: string;
    cwd: string;
    instances: number;
    autorestart: boolean;
    watch: boolean;
    max_memory_restart: string;
    env: {
        NODE_ENV: string;
    };
}[];
