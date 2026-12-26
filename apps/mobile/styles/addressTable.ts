import { StyleSheet } from 'react-native'

import * as Colors from './colors'
import * as Layout from './layout'

export const addressTableStyles = StyleSheet.create({
  addressText: {
    color: Colors.white,
    flexWrap: 'nowrap'
  },
  columnAddress: {
    width: '25%'
  },
  columnIndex: {
    textAlign: 'center',
    width: '5%'
  },
  columnLabel: {
    width: '15%'
  },
  columnSats: {
    flexWrap: 'nowrap',
    textAlign: 'center',
    width: '18%'
  },
  columnTxs: {
    textAlign: 'center',
    width: '10%'
  },
  columnUtxos: {
    textAlign: 'center',
    width: '10%'
  },
  container: {
    flex: 1,
    paddingBottom: 10,
    paddingHorizontal: Layout.mainContainer.paddingHorizontal,
    paddingTop: 10
  },
  headerRow: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: Colors.gray[700],
    justifyContent: 'space-between',
    paddingBottom: 10,
    paddingHorizontal: 4,
    paddingTop: 10
  },
  headerText: {
    color: Colors.gray[300],
    textTransform: 'uppercase'
  },
  indexText: {
    color: Colors.white,
    fontWeight: 'bold',
    textAlign: 'center'
  },
  row: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: Colors.gray[700],
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 12
  }
})
