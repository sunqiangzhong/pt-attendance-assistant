export const defaultConfig = {
  defaultCron: '0 8 * * *',
  theme: 'dark',
  customSites: [],
  hiddenSites: [],
  sites: {
    hddolby: {
      enabled: true,
      notify: true,
      checkinPattern: '签到已得${value}',
      useDefaultCron: false,
      cron: '0 8 * * *'
    },
    hdsky: {
      enabled: true,
      notify: true,
      checkinPattern: '',
      useDefaultCron: false,
      cron: '0 8 * * *',
      prompt: '识别图片中的字母和数字验证码，只返回验证码，不要解释。'
    },
    opencd: {
      enabled: true,
      notify: true,
      checkinPattern: '',
      useDefaultCron: false,
      cron: '0 8 * * *',
      prompt: '识别图片中的字母和数字验证码，只返回验证码，不要解释。'
    },
    u2: {
      enabled: true,
      notify: true,
      checkinPattern: '',
      useDefaultCron: false,
      cron: '0 8 * * *'
    },
    chdbits: {
      enabled: true,
      notify: true,
      checkinPattern: '',
      useDefaultCron: false,
      cron: '0 8 * * *'
    }
  },
  moviePilot: {
    enabled: false,
    baseUrl: '',
    apiKey: '',
    agentPath: '/api/v1/message/agent/stream',
    agentToken: ''
  }
}

export async function loadConfig() {
  const stored = await chrome.storage.local.get('config')
  const config = stored.config || {}

  return {
    ...defaultConfig,
    ...config,
    hiddenSites: Array.isArray(config.hiddenSites) ? config.hiddenSites : [],
    customSites: Array.isArray(config.customSites) ? config.customSites.map(site => ({ useDefaultCron: true, notify: true, waitTime: 0, checkinPattern: '', ...site })) : [],
    sites: Object.fromEntries(Object.entries(defaultConfig.sites).map(([id, setting]) => [id, { ...setting, ...(config.sites?.[id] || {}) }])),
    moviePilot: {
      ...defaultConfig.moviePilot,
      ...(config.moviePilot || {})
    }
  }
}

export async function saveConfig(config) {
  await chrome.storage.local.set({ config })
}
