import { t } from '../i18n'
import type { ReactElement } from 'react'
import type { DbSettings, DriverStatus, EnvStatus } from '../../shared/types'
import { SettingsView } from '../views/SettingsView'
import { Modal } from '../ui'

export interface SettingsModalProps {
  open: boolean
  settings: DbSettings
  env: EnvStatus
  drivers: DriverStatus[]
  saving: boolean
  downloading: string
  downloadingJava: boolean
  onClose: () => void
  onSave: (settings: DbSettings) => void
  onRefresh: () => void
  onDownload: (driverId: string) => void
  onDownloadJava: () => void
  onAddCustomDriver: () => void
  onEditCustomDriver: (driver: DriverStatus) => void
  onDeleteCustomDriver: (driver: DriverStatus) => void
}

export function SettingsModal(props: SettingsModalProps): ReactElement | null {
  if (!props.open) return null
  return (
    <Modal open title={t("数据库设置")} width={720} onClose={props.onClose}>
      <SettingsView
        settings={props.settings}
        env={props.env}
        drivers={props.drivers}
        saving={props.saving}
        downloading={props.downloading}
        downloadingJava={props.downloadingJava}
        onSave={props.onSave}
        onRefresh={props.onRefresh}
        onDownload={props.onDownload}
        onDownloadJava={props.onDownloadJava}
        onAddCustomDriver={props.onAddCustomDriver}
        onEditCustomDriver={props.onEditCustomDriver}
        onDeleteCustomDriver={props.onDeleteCustomDriver}
      />
    </Modal>
  )
}