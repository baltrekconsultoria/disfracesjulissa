define(['jquery'], function ($) {
  'use strict';
  return function DisfracesJulissaSalesbotProbe() {
    var self = this;
    var ACK = 'ENABLE_WIDGET_REQUEST_PROBE';
    function step(handlers) { return { question: handlers, require: [] }; }
    self.callbacks = {
      settings: function () { return true; }, init: function () { return true; },
      bind_actions: function () { return true; }, render: function () { return true; },
      destroy: function () { return true; }, onSave: function () { return true; },
      salesbotDesignerSettings: function () {
        /*
         * The designer must know the same exit that onSalesbotDesignerSave
         * returns. No custom DOM is needed: manifest settings render normally.
         */
        return { exits: [{ code: 'probe_ready', title: 'Probe ready (no request)' }] };
      },
      onSalesbotDesignerSave: function (_handlerCode, params) {
        if (params.enable_request !== ACK || !/^https:\/\//.test(params.probe_url || '')) {
          return JSON.stringify([step([{ handler: 'exits', params: { value: 'probe_ready' } }])]);
        }
        return JSON.stringify([step([{
          handler: 'widget_request',
          params: { url: params.probe_url, data: {
            purpose: 'disfraces_julissa_widget_compatibility_probe',
            lead_id: '{{lead.id}}', contact_id: '{{contact.id}}'
          }}
        }])]);
      }
    };
    return self;
  };
});
